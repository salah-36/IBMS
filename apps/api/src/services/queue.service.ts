import { Queue, type ConnectionOptions } from "bullmq";
import { Redis } from "ioredis";
import type { JobRecord } from "@prisma/client";
import { env, isProduction } from "../config/env.js";
import { logger } from "./logger.service.js";

export const JOB_QUEUE_NAME = "ibms-jobs";
export type QueueJobPayload = { jobRecordId: string };

let redis: Redis | null = null;
let queue: Queue | null = null;

export function durableQueueEnabled() {
  return Boolean(env.REDIS_URL);
}

export function createRedisConnection() {
  if (!env.REDIS_URL) throw new Error("REDIS_URL is not configured");
  return new Redis(env.REDIS_URL, {
    lazyConnect: true,
    maxRetriesPerRequest: null,
    enableReadyCheck: true
  });
}

export function createBullConnectionOptions(): ConnectionOptions {
  if (!env.REDIS_URL) throw new Error("REDIS_URL is not configured");
  const parsed = new URL(env.REDIS_URL);
  return {
    host: parsed.hostname,
    port: Number(parsed.port || 6379),
    username: parsed.username ? decodeURIComponent(parsed.username) : undefined,
    password: parsed.password ? decodeURIComponent(parsed.password) : undefined,
    db: parsed.pathname.length > 1 ? Number(parsed.pathname.slice(1)) : 0,
    tls: parsed.protocol === "rediss:" ? {} : undefined,
    maxRetriesPerRequest: null,
    enableReadyCheck: true
  };
}

async function getRedis() {
  if (!redis) redis = createRedisConnection();
  if (redis.status === "wait") await redis.connect();
  return redis;
}

async function getQueue() {
  if (!queue) queue = new Queue(JOB_QUEUE_NAME, { connection: createBullConnectionOptions() });
  return queue;
}

export async function enqueueJobRecord(job: Pick<JobRecord, "id" | "type" | "scheduledAt" | "maxAttempts">) {
  if (!durableQueueEnabled()) {
    if (isProduction || env.REQUIRE_DURABLE_WORKERS) throw new Error("Durable job queue is required but REDIS_URL is not configured");
    logger.warn("job_queue_disabled", { jobRecordId: job.id, type: job.type });
    return null;
  }

  const targetQueue = await getQueue();
  const existing = await targetQueue.getJob(job.id);
  if (existing) await existing.remove().catch(() => undefined);
  const delay = Math.max(0, job.scheduledAt.getTime() - Date.now());
  return targetQueue.add(job.type, { jobRecordId: job.id }, {
    jobId: job.id,
    attempts: job.maxAttempts,
    delay,
    backoff: { type: "exponential", delay: 5_000 },
    removeOnComplete: { age: 86_400, count: 5_000 },
    removeOnFail: false
  });
}

export async function checkQueueHealth() {
  if (!durableQueueEnabled()) {
    return {
      status: env.REQUIRE_DURABLE_WORKERS || isProduction ? "unavailable" as const : "disabled" as const,
      required: env.REQUIRE_DURABLE_WORKERS || isProduction
    };
  }
  const startedAt = Date.now();
  try {
    const connection = await getRedis();
    const pong = await connection.ping();
    const counts = await (await getQueue()).getJobCounts("waiting", "active", "delayed", "failed");
    return { status: pong === "PONG" ? "ok" as const : "unavailable" as const, required: true, latencyMs: Date.now() - startedAt, counts };
  } catch (error) {
    return { status: "unavailable" as const, required: true, latencyMs: Date.now() - startedAt, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function closeQueueConnections() {
  await queue?.close();
  queue = null;
  if (redis) await redis.quit().catch(() => redis?.disconnect());
  redis = null;
}
