ALTER TABLE "Organization"
ADD COLUMN "onboardingCompletedAt" TIMESTAMPTZ;

ALTER TABLE "EmailMessage"
ADD COLUMN "payload" JSONB;

ALTER TABLE "JobRecord"
ADD COLUMN "deadLetteredAt" TIMESTAMPTZ;

CREATE TABLE "LegalAcceptance" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "documentKey" TEXT NOT NULL,
  "documentVersion" TEXT NOT NULL,
  "ipAddress" TEXT,
  "userAgent" TEXT,
  "acceptedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LegalAcceptance_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "LegalAcceptance_userId_documentKey_documentVersion_key"
ON "LegalAcceptance"("userId", "documentKey", "documentVersion");

CREATE INDEX "LegalAcceptance_organizationId_documentKey_acceptedAt_idx"
ON "LegalAcceptance"("organizationId", "documentKey", "acceptedAt");

ALTER TABLE "LegalAcceptance"
ADD CONSTRAINT "LegalAcceptance_organizationId_fkey"
FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "LegalAcceptance"
ADD CONSTRAINT "LegalAcceptance_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "CycleCountLine" (
  "id" TEXT NOT NULL,
  "cycleCountId" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "expectedQuantity" INTEGER NOT NULL,
  "actualQuantity" INTEGER,
  "variance" INTEGER,
  "unitCost" DECIMAL(12,2) NOT NULL DEFAULT 0,
  CONSTRAINT "CycleCountLine_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CycleCountLine_cycleCountId_productId_key"
ON "CycleCountLine"("cycleCountId", "productId");

CREATE INDEX "CycleCountLine_productId_idx" ON "CycleCountLine"("productId");

ALTER TABLE "CycleCountLine"
ADD CONSTRAINT "CycleCountLine_cycleCountId_fkey"
FOREIGN KEY ("cycleCountId") REFERENCES "CycleCount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CycleCountLine"
ADD CONSTRAINT "CycleCountLine_productId_fkey"
FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "InventoryMovement"
ADD COLUMN "warehouseId" TEXT;

CREATE INDEX "InventoryMovement_warehouseId_createdAt_idx"
ON "InventoryMovement"("warehouseId", "createdAt");

ALTER TABLE "InventoryMovement"
ADD CONSTRAINT "InventoryMovement_warehouseId_fkey"
FOREIGN KEY ("warehouseId") REFERENCES "Warehouse"("id") ON DELETE SET NULL ON UPDATE CASCADE;
