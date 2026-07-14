-- Preserve all legacy states while adding explicit workflow steps.
ALTER TYPE "TransferStatus" ADD VALUE IF NOT EXISTS 'WAITING_SOURCE_SUPERVISOR';
ALTER TYPE "TransferStatus" ADD VALUE IF NOT EXISTS 'WAITING_SOURCE_WAREHOUSE';
ALTER TYPE "ProcurementStatus" ADD VALUE IF NOT EXISTS 'WAITING_SUPERVISOR_RECEIPT';
ALTER TYPE "ProcurementStatus" ADD VALUE IF NOT EXISTS 'WAITING_WAREHOUSE_RECEIPT';

ALTER TABLE "transfer_requests"
  ADD COLUMN "procurement_request_id" INTEGER,
  ADD COLUMN "rejected_by" INTEGER,
  ADD COLUMN "rejection_reason" TEXT,
  ADD COLUMN "approved_at" TIMESTAMP(3),
  ADD COLUMN "rejected_at" TIMESTAMP(3);

ALTER TABLE "transfer_request_items"
  ADD COLUMN "discrepancy_note" TEXT;

ALTER TABLE "procurement_requests"
  ADD COLUMN "rejected_by" INTEGER,
  ADD COLUMN "rejection_reason" TEXT,
  ADD COLUMN "rejected_at" TIMESTAMP(3);

ALTER TABLE "notifications"
  ADD COLUMN "entity_type" VARCHAR(50),
  ADD COLUMN "entity_id" INTEGER,
  ADD COLUMN "action_url" VARCHAR(500),
  ADD COLUMN "metadata" JSONB;

ALTER TABLE "transfer_requests"
  ADD CONSTRAINT "transfer_requests_procurement_request_id_fkey"
  FOREIGN KEY ("procurement_request_id") REFERENCES "procurement_requests"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "idx_transfer_procurement_date"
  ON "transfer_requests"("procurement_request_id", "created_at");

CREATE INDEX "idx_notifications_entity"
  ON "notifications"("entity_type", "entity_id");

