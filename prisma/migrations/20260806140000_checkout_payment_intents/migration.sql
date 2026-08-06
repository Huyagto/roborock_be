ALTER TABLE "payment_attempts"
  ALTER COLUMN "order_id" DROP NOT NULL,
  ADD COLUMN "customer_id" INTEGER,
  ADD COLUMN "checkout_payload" JSONB;

UPDATE "payment_attempts" AS payment_attempt
SET "customer_id" = orders."customer_id"
FROM "orders"
WHERE orders."id" = payment_attempt."order_id";

CREATE INDEX "idx_payment_attempts_customer_date"
  ON "payment_attempts"("customer_id", "created_at");