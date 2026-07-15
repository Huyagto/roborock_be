ALTER TABLE "transfer_requests"
  ADD COLUMN "assigned_by_supervisor_id" INTEGER,
  ADD COLUMN "assigned_at" TIMESTAMP(3);

ALTER TABLE "import_receipts"
  ADD COLUMN "assigned_warehouse_staff_id" INTEGER,
  ADD COLUMN "assigned_by_supervisor_id" INTEGER,
  ADD COLUMN "assigned_at" TIMESTAMP(3);

ALTER TABLE "transfer_requests"
  ADD CONSTRAINT "transfer_requests_assigned_by_supervisor_id_fkey"
  FOREIGN KEY ("assigned_by_supervisor_id") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "import_receipts"
  ADD CONSTRAINT "import_receipts_assigned_warehouse_staff_id_fkey"
  FOREIGN KEY ("assigned_warehouse_staff_id") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "import_receipts_assigned_by_supervisor_id_fkey"
  FOREIGN KEY ("assigned_by_supervisor_id") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "idx_transfer_receiver_status"
  ON "transfer_requests"("received_by", "status");

CREATE INDEX "idx_import_receipts_assignee_status"
  ON "import_receipts"("assigned_warehouse_staff_id", "status");
