import { Worker } from "bullmq";
import { env } from "./config/env.js";
import { prisma } from "./config/prisma.js";
import { processDurableJob } from "./services/job-processor.service.js";
import { createBullConnectionOptions, JOB_QUEUE_NAME, type QueueJobPayload } from "./services/queue.service.js";
import { logger } from "./services/logger.service.js";
import { initObservability } from "./services/observability.service.js";

initObservability();

if (!env.REDIS_URL) {
  throw new Error("The IBMS worker requires REDIS_URL.");
}

await prisma.$connect();
const connection = createBullConnectionOptions();
const worker = new Worker<QueueJobPayload>(JOB_QUEUE_NAME, async (bullJob) => {
  const record = await prisma.jobRecord.findUnique({ where: { id: bullJob.data.jobRecordId } });
  if (!record) throw new Error(`Job record ${bullJob.data.jobRecordId} no longer exists`);

  const attempt = bullJob.attemptsMade + 1;
  await prisma.jobRecord.update({
    where: { id: record.id },
    data: { status: "RUNNING", attempts: attempt, startedAt: new Date(), lastError: null, deadLetteredAt: null }
  });

  try {
    const result = await processDurableJob(record);
    await prisma.jobRecord.update({
      where: { id: record.id },
      data: { status: "COMPLETED", result, completedAt: new Date(), lastError: null }
    });
    return result;
  } catch (error) {
    const finalAttempt = attempt >= record.maxAttempts;
    await prisma.jobRecord.update({
      where: { id: record.id },
      data: {
        status: finalAttempt ? "FAILED" : "QUEUED",
        lastError: error instanceof Error ? error.message : String(error),
        deadLetteredAt: finalAttempt ? new Date() : null
      }
    });
    throw error;
  }
}, {
  connection,
  concurrency: env.WORKER_CONCURRENCY
});

worker.on("completed", (job) => logger.info("worker_job_completed", { jobRecordId: job.data.jobRecordId, attempt: job.attemptsMade }));
worker.on("failed", (job, error) => logger.error("worker_job_failed", { jobRecordId: job?.data.jobRecordId, attempt: job?.attemptsMade, error: error.message }));
worker.on("error", (error) => logger.error("worker_error", { error: error.message }));
logger.info("worker_started", { queue: JOB_QUEUE_NAME, concurrency: env.WORKER_CONCURRENCY });

async function shutdown(signal: string) {
  logger.info("worker_shutdown_started", { signal });
  await worker.close();
  await prisma.$disconnect();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
