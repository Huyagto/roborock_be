ALTER TABLE "product_serials"
ADD COLUMN "lifecycle_status" VARCHAR(30) NOT NULL DEFAULT 'ACTIVE';

ALTER TABLE "replacement_order_links"
ADD COLUMN "original_product_serial_id" INTEGER,
ADD COLUMN "replacement_product_serial_id" INTEGER,
ADD COLUMN "warehouse_id" INTEGER;

ALTER TABLE "replacement_order_links"
ADD CONSTRAINT "replacement_order_links_original_product_serial_id_fkey"
FOREIGN KEY ("original_product_serial_id") REFERENCES "product_serials"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "replacement_order_links"
ADD CONSTRAINT "replacement_order_links_replacement_product_serial_id_fkey"
FOREIGN KEY ("replacement_product_serial_id") REFERENCES "product_serials"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "replacement_order_links"
ADD CONSTRAINT "replacement_order_links_warehouse_id_fkey"
FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id")
ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "idx_replacement_original_serial"
ON "replacement_order_links"("original_product_serial_id");

CREATE INDEX "idx_replacement_issued_serial"
ON "replacement_order_links"("replacement_product_serial_id");

CREATE INDEX "idx_replacement_warehouse"
ON "replacement_order_links"("warehouse_id");