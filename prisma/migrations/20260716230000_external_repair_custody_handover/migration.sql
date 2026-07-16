ALTER TYPE "AfterSalesStatus" ADD VALUE IF NOT EXISTS 'WAITING_TECH_HANDOVER_TO_WAREHOUSE';
ALTER TYPE "AfterSalesStatus" ADD VALUE IF NOT EXISTS 'WAITING_WAREHOUSE_EXTERNAL_RECEIPT';
ALTER TABLE "external_repair_records"
  ADD COLUMN "supplier_id" INTEGER,
  ADD COLUMN "technical_handed_over_at" TIMESTAMP(3),
  ADD COLUMN "technical_handed_over_by_id" INTEGER,
  ADD COLUMN "technical_handover_note" TEXT,
  ADD COLUMN "warehouse_received_at" TIMESTAMP(3),
  ADD COLUMN "warehouse_received_by_id" INTEGER,
  ADD COLUMN "warehouse_receipt_note" TEXT;
CREATE INDEX "idx_external_repairs_supplier" ON "external_repair_records"("supplier_id");
