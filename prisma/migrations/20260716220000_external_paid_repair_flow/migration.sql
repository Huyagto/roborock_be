ALTER TYPE "AfterSalesStatus" ADD VALUE IF NOT EXISTS 'WAITING_SUPERVISOR_REPAIR_APPROVAL';
ALTER TYPE "AfterSalesStatus" ADD VALUE IF NOT EXISTS 'TECHNICAL_REPAIR_REVIEW_REQUIRED';
ALTER TYPE "AfterSalesStatus" ADD VALUE IF NOT EXISTS 'WAITING_OPERATIONS_REPAIR_APPROVAL';
ALTER TYPE "AfterSalesStatus" ADD VALUE IF NOT EXISTS 'SUPERVISOR_REPAIR_REVIEW_REQUIRED';
ALTER TYPE "AfterSalesStatus" ADD VALUE IF NOT EXISTS 'WAITING_BOD_REPAIR_APPROVAL';
ALTER TYPE "AfterSalesStatus" ADD VALUE IF NOT EXISTS 'OPERATIONS_REPAIR_REVIEW_REQUIRED';
ALTER TYPE "AfterSalesStatus" ADD VALUE IF NOT EXISTS 'WAITING_WAREHOUSE_EXTERNAL_SEND';
ALTER TYPE "AfterSalesStatus" ADD VALUE IF NOT EXISTS 'WAITING_EXTERNAL_REPAIR';
ALTER TYPE "AfterSalesStatus" ADD VALUE IF NOT EXISTS 'WAITING_CUSTOMER_PICKUP';
ALTER TYPE "WarrantyInspectionResult" ADD VALUE IF NOT EXISTS 'OUT_OF_WARRANTY_PAID_REPAIR';

CREATE TABLE "external_repair_records" (
  "id" SERIAL NOT NULL,
  "case_id" INTEGER NOT NULL,
  "customer_id" INTEGER NOT NULL,
  "order_id" INTEGER,
  "pos_order_id" INTEGER,
  "product_id" INTEGER NOT NULL,
  "branch_id" INTEGER NOT NULL,
  "technical_inspection_note" TEXT,
  "out_of_warranty_reason" TEXT NOT NULL,
  "customer_repair_consent" BOOLEAN NOT NULL,
  "estimated_repair_cost" DECIMAL(15,2),
  "actual_repair_cost" DECIMAL(15,2),
  "repair_description" TEXT NOT NULL,
  "request_note" TEXT,
  "requested_by_id" INTEGER NOT NULL,
  "requested_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "supervisor_decision" VARCHAR(20),
  "supervisor_decision_by_id" INTEGER,
  "supervisor_decision_at" TIMESTAMP(3),
  "supervisor_reject_reason" TEXT,
  "operations_decision" VARCHAR(20),
  "operations_decision_by_id" INTEGER,
  "operations_decision_at" TIMESTAMP(3),
  "operations_reject_reason" TEXT,
  "bod_decision" VARCHAR(20),
  "bod_decision_by_id" INTEGER,
  "bod_decision_at" TIMESTAMP(3),
  "bod_reject_reason" TEXT,
  "external_repair_reference_code" VARCHAR(120),
  "external_repair_unit_name" VARCHAR(200),
  "sent_external_at" TIMESTAMP(3),
  "sent_external_by_id" INTEGER,
  "sent_external_note" TEXT,
  "returned_from_external_at" TIMESTAMP(3),
  "returned_from_external_by_id" INTEGER,
  "external_repair_result" TEXT,
  "return_note" TEXT,
  "pickup_ready_at" TIMESTAMP(3),
  "current_location_type" VARCHAR(50),
  "delivered_to_customer_at" TIMESTAMP(3),
  "delivered_by_id" INTEGER,
  "delivery_note" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "external_repair_records_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "external_repair_records_case_id_key" ON "external_repair_records"("case_id");
CREATE INDEX "idx_external_repairs_branch_date" ON "external_repair_records"("branch_id", "created_at");
ALTER TABLE "external_repair_records" ADD CONSTRAINT "external_repair_records_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "after_sales_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;
