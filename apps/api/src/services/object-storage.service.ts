import { createReadStream } from "node:fs";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { env, isProduction } from "../config/env.js";
import { ApiError } from "../lib/errors.js";

const localRoot = resolve(process.cwd(), env.FILE_STORAGE_DIR);

function s3Client() {
  if (!env.S3_BUCKET || !env.S3_ACCESS_KEY_ID || !env.S3_SECRET_ACCESS_KEY) return null;
  return new S3Client({
    region: env.S3_REGION,
    endpoint: env.S3_ENDPOINT || undefined,
    forcePathStyle: Boolean(env.S3_ENDPOINT),
    credentials: {
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY
    }
  });
}

export function storageProvider() {
  return s3Client() ? "s3" : "local";
}

type ObjectDownload =
  | { provider: "s3"; url: string; expiresAt: Date }
  | { provider: "local"; stream: ReturnType<typeof createReadStream> };

export async function putObject(storageKey: string, buffer: Buffer, mimeType: string) {
  const client = s3Client();
  if (client && env.S3_BUCKET) {
    await client.send(new PutObjectCommand({
      Bucket: env.S3_BUCKET,
      Key: storageKey,
      Body: buffer,
      ContentType: mimeType,
      ServerSideEncryption: "AES256"
    }));
    return { provider: "s3" as const, storageKey };
  }
  if (isProduction) throw new ApiError(503, "Production object storage is unavailable");

  const absolutePath = join(localRoot, storageKey);
  await mkdir(dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, buffer);
  return { provider: "local" as const, storageKey };
}

export async function getObjectDownload(storageKey: string): Promise<ObjectDownload> {
  const client = s3Client();
  if (client && env.S3_BUCKET) {
    const expiresIn = 60 * 5;
    return {
      provider: "s3" as const,
      url: await getSignedUrl(client, new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: storageKey }), { expiresIn }),
      expiresAt: new Date(Date.now() + expiresIn * 1000)
    };
  }
  if (isProduction) throw new ApiError(503, "Production object storage is unavailable");

  const absolutePath = join(localRoot, storageKey);
  await stat(absolutePath).catch(() => {
    throw new ApiError(404, "Stored file is missing");
  });
  return { provider: "local" as const, stream: createReadStream(absolutePath) };
}

export async function runMalwareScan(buffer: Buffer, mimeType: string) {
  if (env.MALWARE_SCAN_URL) {
    const response = await fetch(env.MALWARE_SCAN_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(env.MALWARE_SCAN_TOKEN ? { Authorization: `Bearer ${env.MALWARE_SCAN_TOKEN}` } : {})
      },
      body: JSON.stringify({ mimeType, contentBase64: buffer.toString("base64") })
    });
    if (!response.ok) throw new ApiError(503, "Malware scanning provider is unavailable");
    const result = await response.json() as { status?: string; details?: Record<string, unknown> };
    if (!["CLEAN", "QUARANTINED"].includes(result.status ?? "")) throw new ApiError(503, "Malware scanning provider returned an invalid result");
    return {
      status: result.status as "CLEAN" | "QUARANTINED",
      details: { engine: "external", mimeType, scannedAt: new Date().toISOString(), ...(result.details ?? {}) }
    };
  }
  if (isProduction) throw new ApiError(503, "Production malware scanning is unavailable");

  const probe = buffer.subarray(0, Math.min(buffer.length, 4096)).toString("utf8").toLowerCase();
  const suspicious = ["<script", "eicar-standard-antivirus-test-file", "powershell -", "cmd.exe", "wscript.shell"].some((pattern) => probe.includes(pattern));

  return {
    status: suspicious ? "QUARANTINED" as const : "CLEAN" as const,
    details: {
      engine: "ibms-static-scan",
      mimeType,
      scannedAt: new Date().toISOString(),
      suspicious
    }
  };
}
