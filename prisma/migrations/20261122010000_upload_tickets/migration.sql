CREATE TYPE "UploadTicketStatus" AS ENUM ('PENDING', 'VALIDATING', 'COMPLETED', 'FAILED', 'EXPIRED');

CREATE TABLE "upload_tickets" (
  "id" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "ownerId" TEXT NOT NULL,
  "purpose" TEXT NOT NULL,
  "expectedMime" TEXT NOT NULL,
  "expectedSize" INTEGER NOT NULL,
  "status" "UploadTicketStatus" NOT NULL DEFAULT 'PENDING',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "claimedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "lastError" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "upload_tickets_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "upload_tickets_key_key" ON "upload_tickets"("key");
CREATE INDEX "upload_tickets_status_expiresAt_idx" ON "upload_tickets"("status", "expiresAt");
CREATE INDEX "upload_tickets_ownerId_createdAt_idx" ON "upload_tickets"("ownerId", "createdAt");

ALTER TABLE "upload_tickets"
  ADD CONSTRAINT "upload_tickets_ownerId_fkey"
  FOREIGN KEY ("ownerId") REFERENCES "users"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
