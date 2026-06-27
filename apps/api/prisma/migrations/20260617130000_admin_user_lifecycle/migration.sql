ALTER TABLE "User"
  ADD COLUMN "suspendedAt" TIMESTAMP(3),
  ADD COLUMN "suspensionReason" TEXT,
  ADD COLUMN "deletedAt" TIMESTAMP(3);

CREATE INDEX "User_organizationId_isActive_deletedAt_idx" ON "User"("organizationId", "isActive", "deletedAt");
