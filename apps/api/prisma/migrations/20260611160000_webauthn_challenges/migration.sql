CREATE TABLE "WebAuthnChallenge" (
  "id" TEXT NOT NULL,
  "organizationId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "type" TEXT NOT NULL,
  "challenge" TEXT NOT NULL,
  "expiresAt" TIMESTAMPTZ NOT NULL,
  "usedAt" TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WebAuthnChallenge_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "WebAuthnChallenge_userId_type_expiresAt_idx"
ON "WebAuthnChallenge"("userId", "type", "expiresAt");

CREATE INDEX "WebAuthnChallenge_organizationId_createdAt_idx"
ON "WebAuthnChallenge"("organizationId", "createdAt");

ALTER TABLE "WebAuthnChallenge"
ADD CONSTRAINT "WebAuthnChallenge_organizationId_fkey"
FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "WebAuthnChallenge"
ADD CONSTRAINT "WebAuthnChallenge_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
