ALTER TABLE "pos_orders"
ADD COLUMN IF NOT EXISTS "customer_id" INTEGER;

CREATE INDEX IF NOT EXISTS "idx_pos_orders_customer" ON "pos_orders"("customer_id");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'pos_orders_customer_id_fkey'
  ) THEN
    ALTER TABLE "pos_orders"
    ADD CONSTRAINT "pos_orders_customer_id_fkey"
    FOREIGN KEY ("customer_id") REFERENCES "users"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
