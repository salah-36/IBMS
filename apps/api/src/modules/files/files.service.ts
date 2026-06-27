import { FileAssetType } from "@prisma/client";
import { createHash, randomUUID } from "node:crypto";
import { basename, extname } from "node:path";
import { prisma } from "../../config/prisma.js";
import { ApiError } from "../../lib/errors.js";
import { recordAuditLog, type AuditContext } from "../../services/audit.service.js";
import { getObjectDownload, putObject, runMalwareScan, storageProvider } from "../../services/object-storage.service.js";
import type { z } from "zod";
import type { fileUploadSchema } from "./files.schemas.js";

type StoredFile = NonNullable<Awaited<ReturnType<typeof prisma.fileAsset.findFirst>>>;
type FileDownload = { asset: StoredFile; url: string } | { asset: StoredFile; stream: NodeJS.ReadableStream };

const maxFileBytes = 5 * 1024 * 1024;
const allowedMimeTypes = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
  "text/plain",
  "text/csv",
  "application/json"
]);

const typeMimeRules: Record<FileAssetType, (mimeType: string) => boolean> = {
  RECEIPT: (mimeType) => ["application/pdf", "image/png", "image/jpeg", "image/webp"].includes(mimeType),
  PRODUCT_IMAGE: (mimeType) => mimeType.startsWith("image/"),
  EMPLOYEE_DOCUMENT: (mimeType) => ["application/pdf", "image/png", "image/jpeg"].includes(mimeType),
  ATTACHMENT: (mimeType) => allowedMimeTypes.has(mimeType),
  INVOICE_PDF: (mimeType) => mimeType === "application/pdf",
  REPORT_EXPORT: (mimeType) => ["application/json", "text/csv", "application/pdf"].includes(mimeType)
};

function decodeBase64(input: string) {
  const payload = input.includes(",") ? input.split(",").pop() ?? "" : input;
  try {
    return Buffer.from(payload, "base64");
  } catch {
    throw new ApiError(400, "Invalid base64 file content");
  }
}

function safeExtension(fileName: string) {
  const extension = extname(fileName).toLowerCase().replace(/[^.a-z0-9]/g, "");
  return extension.slice(0, 12);
}

function objectKey(...parts: string[]) {
  return parts.join("/");
}

export async function uploadFile(organizationId: string, uploadedById: string, input: z.infer<typeof fileUploadSchema>, context: AuditContext) {
  const type = input.type as FileAssetType;
  if (!allowedMimeTypes.has(input.mimeType) || !typeMimeRules[type](input.mimeType)) {
    throw new ApiError(400, "File type is not allowed for this upload category");
  }

  const buffer = decodeBase64(input.contentBase64);
  if (!buffer.length) throw new ApiError(400, "Uploaded file is empty");
  if (buffer.length > maxFileBytes) throw new ApiError(413, "Uploaded file exceeds the 5 MB limit");
  const scan = await runMalwareScan(buffer, input.mimeType);
  if (scan.status === "QUARANTINED") {
    throw new ApiError(400, "Uploaded file failed security scanning", scan.details);
  }

  const checksum = createHash("sha256").update(buffer).digest("hex");
  const storageKey = objectKey(organizationId, type.toLowerCase(), `${randomUUID()}${safeExtension(input.fileName)}`);
  await putObject(storageKey, buffer, input.mimeType);

  const asset = await prisma.fileAsset.create({
    data: {
      organizationId,
      uploadedById,
      type,
      originalName: basename(input.fileName),
      mimeType: input.mimeType,
      sizeBytes: buffer.length,
      storageKey,
      checksum,
      scanStatus: scan.status,
      scanDetails: scan.details
    }
  });

  await recordAuditLog({
    ...context,
    organizationId,
    actorUserId: uploadedById,
    action: "file.uploaded",
    entityType: "FileAsset",
    entityId: asset.id,
    metadata: { type, mimeType: input.mimeType, sizeBytes: buffer.length, provider: storageProvider(), scanStatus: scan.status }
  });

  return asset;
}

export async function listFiles(organizationId: string) {
  return prisma.fileAsset.findMany({
    where: { organizationId },
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { uploadedBy: { select: { name: true, email: true } } }
  });
}

export async function getFileDownload(organizationId: string, fileId: string): Promise<FileDownload> {
  const asset = await prisma.fileAsset.findFirst({ where: { id: fileId, organizationId } });
  if (!asset) throw new ApiError(404, "File not found");
  if (asset.scanStatus === "QUARANTINED") throw new ApiError(403, "File is quarantined");

  const download = await getObjectDownload(asset.storageKey);
  if (download.provider === "s3") {
    await prisma.fileAsset.update({ where: { id: asset.id }, data: { signedUrlExpiresAt: download.expiresAt } });
    return { asset, url: download.url };
  }

  return {
    asset,
    stream: download.stream
  };
}
