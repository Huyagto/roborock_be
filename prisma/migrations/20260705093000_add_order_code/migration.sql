ALTER TABLE "orders"
ADD COLUMN "order_code" VARCHAR(32);

UPDATE "orders"
SET "order_code" = CONCAT(
  'RBV-',
  TO_CHAR("created_at", 'YYYYMMDD'),
  '-',
  UPPER(SUBSTRING(MD5(CONCAT("id"::text, '-', "created_at"::text)) FROM 1 FOR 6))
)
WHERE "order_code" IS NULL;

ALTER TABLE "orders"
ALTER COLUMN "order_code" SET NOT NULL;

CREATE UNIQUE INDEX "uq_orders_code" ON "orders"("order_code");
