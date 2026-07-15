CREATE TYPE "ConversationType" AS ENUM ('GENERAL', 'COMPLAINT', 'WARRANTY');
CREATE TYPE "ProductOwnership" AS ENUM ('COMPANY', 'CUSTOMER');
CREATE TYPE "WarrantyCoverageStatus" AS ENUM ('ACTIVE', 'EXPIRED', 'UNKNOWN');
CREATE TYPE "WarrantyInspectionResult" AS ENUM ('NO_FAULT_FOUND', 'WARRANTY_ELIGIBLE', 'WARRANTY_REJECTED', 'OUT_OF_WARRANTY_SUPPLIER_RETURN');
CREATE TYPE "WarrantyDeliveryMethod" AS ENUM ('SELF_DROPOFF', 'CARRIER_PICKUP');
CREATE TYPE "SerialVerificationStatus" AS ENUM ('PENDING', 'MATCHED', 'MISMATCH');
CREATE TYPE "CustomerProductHoldingStatus" AS ENUM ('HOLDING', 'WAITING_SUPPLIER_DISPATCH', 'SENT_TO_SUPPLIER', 'READY_TO_RETURN', 'RETURNED_TO_CUSTOMER');

ALTER TYPE "TicketType" ADD VALUE IF NOT EXISTS 'COMPLAINT';
ALTER TYPE "InventoryTransactionType" ADD VALUE IF NOT EXISTS 'WARRANTY_REPLACEMENT_OUT';
ALTER TYPE "AfterSalesStatus" ADD VALUE IF NOT EXISTS 'WAITING_FOR_PRODUCT';
ALTER TYPE "AfterSalesStatus" ADD VALUE IF NOT EXISTS 'SERIAL_MISMATCH';
ALTER TYPE "AfterSalesStatus" ADD VALUE IF NOT EXISTS 'TECH_INSPECTING';
ALTER TYPE "AfterSalesStatus" ADD VALUE IF NOT EXISTS 'NO_FAULT_FOUND';
ALTER TYPE "AfterSalesStatus" ADD VALUE IF NOT EXISTS 'WAITING_REPLACEMENT_APPROVAL';
ALTER TYPE "AfterSalesStatus" ADD VALUE IF NOT EXISTS 'TECH_RECHECK_REQUIRED';
ALTER TYPE "AfterSalesStatus" ADD VALUE IF NOT EXISTS 'REPLACEMENT_APPROVED';
ALTER TYPE "AfterSalesStatus" ADD VALUE IF NOT EXISTS 'WARRANTY_REJECTED';
ALTER TYPE "AfterSalesStatus" ADD VALUE IF NOT EXISTS 'WAITING_CUSTOMER_SUPPLIER_CONFIRMATION';
ALTER TYPE "AfterSalesStatus" ADD VALUE IF NOT EXISTS 'CUSTOMER_APPROVED_SUPPLIER_RETURN';
ALTER TYPE "AfterSalesStatus" ADD VALUE IF NOT EXISTS 'CUSTOMER_DECLINED_SUPPLIER_RETURN';
ALTER TYPE "AfterSalesStatus" ADD VALUE IF NOT EXISTS 'WAITING_SUPPLIER_DISPATCH';
ALTER TYPE "AfterSalesStatus" ADD VALUE IF NOT EXISTS 'SENT_TO_SUPPLIER';
ALTER TYPE "AfterSalesStatus" ADD VALUE IF NOT EXISTS 'READY_TO_RETURN';
ALTER TYPE "AfterSalesStatus" ADD VALUE IF NOT EXISTS 'READY_TO_DELIVER_REPLACEMENT';

ALTER TABLE "chat_sessions"
  ADD COLUMN "conversation_type" "ConversationType" NOT NULL DEFAULT 'GENERAL',
  ADD COLUMN "flow_step" VARCHAR(80),
  ADD COLUMN "flow_state" JSONB,
  ADD COLUMN "flow_version" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "faulty_products"
  ADD COLUMN "serial_number" VARCHAR(120),
  ADD COLUMN "ownership" "ProductOwnership" NOT NULL DEFAULT 'COMPANY';

ALTER TABLE "after_sales_cases"
  ADD COLUMN "actual_serial_number" VARCHAR(120),
  ADD COLUMN "serial_verification" "SerialVerificationStatus" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN "warranty_start_date" TIMESTAMP(3),
  ADD COLUMN "warranty_end_date" TIMESTAMP(3),
  ADD COLUMN "warranty_status" "WarrantyCoverageStatus" NOT NULL DEFAULT 'UNKNOWN',
  ADD COLUMN "issue_category" VARCHAR(100),
  ADD COLUMN "delivery_method" "WarrantyDeliveryMethod",
  ADD COLUMN "shipping_payer" VARCHAR(50),
  ADD COLUMN "received_condition" TEXT,
  ADD COLUMN "received_accessories" JSONB,
  ADD COLUMN "handover_images" JSONB,
  ADD COLUMN "inspection_checklist" JSONB,
  ADD COLUMN "selected_fault_codes" JSONB,
  ADD COLUMN "inspection_result" "WarrantyInspectionResult",
  ADD COLUMN "inspection_note" TEXT,
  ADD COLUMN "inspected_at" TIMESTAMP(3),
  ADD COLUMN "customer_supplier_consent" BOOLEAN,
  ADD COLUMN "supplier_sent_at" TIMESTAMP(3);

CREATE TABLE "customer_product_holdings" (
  "id" SERIAL PRIMARY KEY,
  "customer_id" INTEGER NOT NULL,
  "after_sales_case_id" INTEGER NOT NULL,
  "order_id" INTEGER,
  "order_item_id" INTEGER,
  "product_id" INTEGER NOT NULL,
  "serial_number" VARCHAR(120) NOT NULL,
  "branch_id" INTEGER NOT NULL,
  "received_by" INTEGER NOT NULL,
  "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "external_condition" TEXT,
  "customer_consent" BOOLEAN NOT NULL DEFAULT false,
  "supplier_id" INTEGER,
  "supplier_return_request_id" INTEGER,
  "sent_to_supplier_at" TIMESTAMP(3),
  "sent_to_supplier_by" INTEGER,
  "status" "CustomerProductHoldingStatus" NOT NULL DEFAULT 'HOLDING',
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "customer_product_holdings_after_sales_case_id_key" UNIQUE ("after_sales_case_id")
);

CREATE INDEX "idx_customer_product_holding_branch_status" ON "customer_product_holdings"("branch_id", "status");
CREATE INDEX "idx_customer_product_holding_customer" ON "customer_product_holdings"("customer_id", "created_at");
