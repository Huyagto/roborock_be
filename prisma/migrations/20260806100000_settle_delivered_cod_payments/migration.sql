UPDATE "payments" AS p
SET
  "status" = 'SUCCEEDED',
  "paid_at" = COALESCE(p."paid_at", o."delivered_at", o."updated_at"),
  "transaction_code" = COALESCE(p."transaction_code", 'COD-' || o."id"::text),
  "amount" = o."total_amount"
FROM "orders" AS o
WHERE p."order_id" = o."id"
  AND p."method" = 'COD'
  AND p."status" IN ('PENDING', 'PROCESSING')
  AND o."payment_method" = 'COD'
  AND o."status" = 'DELIVERED';
