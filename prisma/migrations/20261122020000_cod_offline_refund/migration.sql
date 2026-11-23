ALTER TABLE "refunds"
  ADD COLUMN "offlineConfirmedAt" TIMESTAMP(3),
  ADD COLUMN "offlineConfirmedById" TEXT,
  ADD COLUMN "offlineConfirmationNote" TEXT;

CREATE INDEX "refunds_offlineConfirmedById_idx" ON "refunds"("offlineConfirmedById");

ALTER TABLE "refunds"
  ADD CONSTRAINT "refunds_offlineConfirmedById_fkey"
  FOREIGN KEY ("offlineConfirmedById") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
