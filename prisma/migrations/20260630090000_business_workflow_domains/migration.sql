CREATE TYPE "TicketType" AS ENUM ('GENERAL', 'ORDER_SUPPORT', 'PRODUCT_FAULT', 'WARRANTY', 'FEEDBACK');

CREATE TYPE "TicketStatus" AS ENUM (
  'OPEN',
  'SERVICE_REVIEWING',
  'ESCALATED_TO_TECH',
  'TECH_REVIEWING',
  'WAITING_CUSTOMER',
  'RESOLVED',
  'CLOSED',
  'CANCELLED'
);

CREATE TYPE "ProcurementStatus" AS ENUM (
  'PENDING_SUPERVISOR_APPROVAL',
  'SUPERVISOR_APPROVED',
  'OPS_REVIEWING',
  'WAITING_BOD_APPROVAL',
  'BOD_APPROVED',
  'REJECTED',
  'COMPLETED',
  'CANCELLED'
);

CREATE TABLE "customer_tickets" (
  "id" SERIAL NOT NULL,
  "customer_id" INTEGER,
  "branch_id" INTEGER,
  "order_id" INTEGER,
  "pos_order_id" INTEGER,
  "product_id" INTEGER,
  "assigned_service_id" INTEGER,
  "assigned_tech_id" INTEGER,
  "resolved_by" INTEGER,
  "type" "TicketType" NOT NULL DEFAULT 'GENERAL',
  "status" "TicketStatus" NOT NULL DEFAULT 'OPEN',
  "subject" VARCHAR(200) NOT NULL,
  "message" TEXT NOT NULL,
  "resolution" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  "resolved_at" TIMESTAMP(3),
  CONSTRAINT "customer_tickets_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "procurement_requests" (
  "id" SERIAL NOT NULL,
  "warehouse_id" INTEGER NOT NULL,
  "supplier_id" INTEGER,
  "requested_by" INTEGER NOT NULL,
  "supervisor_approved_by" INTEGER,
  "ops_reviewed_by" INTEGER,
  "bod_approved_by" INTEGER,
  "import_receipt_id" INTEGER,
  "status" "ProcurementStatus" NOT NULL DEFAULT 'PENDING_SUPERVISOR_APPROVAL',
  "note" TEXT,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "supervisor_approved_at" TIMESTAMP(3),
  "ops_reviewed_at" TIMESTAMP(3),
  "bod_approved_at" TIMESTAMP(3),
  "completed_at" TIMESTAMP(3),
  CONSTRAINT "procurement_requests_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "procurement_request_items" (
  "id" SERIAL NOT NULL,
  "request_id" INTEGER NOT NULL,
  "product_id" INTEGER NOT NULL,
  "quantity" INTEGER NOT NULL,
  "estimated_import_price" DECIMAL(15,2) NOT NULL DEFAULT 0,
  CONSTRAINT "procurement_request_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "idx_customer_tickets_branch_status" ON "customer_tickets"("branch_id", "status");
CREATE INDEX "idx_customer_tickets_customer_date" ON "customer_tickets"("customer_id", "created_at");
CREATE INDEX "idx_customer_tickets_type_status" ON "customer_tickets"("type", "status");

CREATE UNIQUE INDEX "procurement_requests_import_receipt_id_key" ON "procurement_requests"("import_receipt_id");
CREATE INDEX "idx_procurement_requests_warehouse_status" ON "procurement_requests"("warehouse_id", "status");
CREATE INDEX "idx_procurement_requests_status_date" ON "procurement_requests"("status", "created_at");
CREATE UNIQUE INDEX "uq_procurement_request_product" ON "procurement_request_items"("request_id", "product_id");

ALTER TABLE "customer_tickets"
ADD CONSTRAINT "customer_tickets_customer_id_fkey"
FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "customer_tickets"
ADD CONSTRAINT "customer_tickets_branch_id_fkey"
FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "customer_tickets"
ADD CONSTRAINT "customer_tickets_order_id_fkey"
FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "customer_tickets"
ADD CONSTRAINT "customer_tickets_pos_order_id_fkey"
FOREIGN KEY ("pos_order_id") REFERENCES "pos_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "customer_tickets"
ADD CONSTRAINT "customer_tickets_product_id_fkey"
FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "customer_tickets"
ADD CONSTRAINT "customer_tickets_assigned_service_id_fkey"
FOREIGN KEY ("assigned_service_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "customer_tickets"
ADD CONSTRAINT "customer_tickets_assigned_tech_id_fkey"
FOREIGN KEY ("assigned_tech_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "customer_tickets"
ADD CONSTRAINT "customer_tickets_resolved_by_fkey"
FOREIGN KEY ("resolved_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "procurement_requests"
ADD CONSTRAINT "procurement_requests_warehouse_id_fkey"
FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "procurement_requests"
ADD CONSTRAINT "procurement_requests_supplier_id_fkey"
FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "procurement_requests"
ADD CONSTRAINT "procurement_requests_requested_by_fkey"
FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "procurement_requests"
ADD CONSTRAINT "procurement_requests_supervisor_approved_by_fkey"
FOREIGN KEY ("supervisor_approved_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "procurement_requests"
ADD CONSTRAINT "procurement_requests_ops_reviewed_by_fkey"
FOREIGN KEY ("ops_reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "procurement_requests"
ADD CONSTRAINT "procurement_requests_bod_approved_by_fkey"
FOREIGN KEY ("bod_approved_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "procurement_requests"
ADD CONSTRAINT "procurement_requests_import_receipt_id_fkey"
FOREIGN KEY ("import_receipt_id") REFERENCES "import_receipts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "procurement_request_items"
ADD CONSTRAINT "procurement_request_items_request_id_fkey"
FOREIGN KEY ("request_id") REFERENCES "procurement_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "procurement_request_items"
ADD CONSTRAINT "procurement_request_items_product_id_fkey"
FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
