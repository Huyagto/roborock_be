ALTER TABLE "chat_sessions"
  ADD COLUMN "anonymous_token_hash" VARCHAR(64);

ALTER TABLE "customer_product_holdings"
  ADD CONSTRAINT "customer_product_holdings_customer_id_fkey"
    FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "customer_product_holdings_after_sales_case_id_fkey"
    FOREIGN KEY ("after_sales_case_id") REFERENCES "after_sales_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "customer_product_holdings_order_id_fkey"
    FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "customer_product_holdings_order_item_id_fkey"
    FOREIGN KEY ("order_item_id") REFERENCES "order_items"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "customer_product_holdings_product_id_fkey"
    FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "customer_product_holdings_branch_id_fkey"
    FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "customer_product_holdings_received_by_fkey"
    FOREIGN KEY ("received_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "customer_product_holdings_supplier_id_fkey"
    FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "customer_product_holdings_sent_to_supplier_by_fkey"
    FOREIGN KEY ("sent_to_supplier_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE UNIQUE INDEX "uq_faulty_products_serial_active"
  ON "faulty_products"("serial_number")
  WHERE "serial_number" IS NOT NULL AND "status" IN ('PENDING', 'REPAIRING', 'WARRANTY');

ALTER TABLE "supplier_return_items"
  ALTER COLUMN "faulty_product_id" DROP NOT NULL,
  ADD COLUMN "customer_product_holding_id" INTEGER;

CREATE UNIQUE INDEX "uq_supplier_return_customer_holding"
  ON "supplier_return_items"("case_id", "customer_product_holding_id");

ALTER TABLE "supplier_return_items"
  ADD CONSTRAINT "supplier_return_items_customer_holding_fkey"
    FOREIGN KEY ("customer_product_holding_id") REFERENCES "customer_product_holdings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "customer_product_holdings"
  ADD CONSTRAINT "customer_product_holdings_supplier_return_request_id_fkey"
    FOREIGN KEY ("supplier_return_request_id") REFERENCES "supplier_return_cases"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "supplier_return_items"
  ADD CONSTRAINT "supplier_return_item_source_check"
    CHECK (("faulty_product_id" IS NOT NULL)::int + ("customer_product_holding_id" IS NOT NULL)::int = 1);
