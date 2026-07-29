-- Warranty terms are a purchase-time policy. Editing a product later must not alter sold items.
ALTER TABLE "order_items"
  ADD COLUMN "warranty_months_at_purchase" INTEGER;

ALTER TABLE "pos_order_items"
  ADD COLUMN "warranty_months_at_purchase" INTEGER;

-- Prefer an existing after-sales snapshot for historical sales; otherwise freeze the current product policy once.
UPDATE "order_items" AS item
SET "warranty_months_at_purchase" = COALESCE(
  (
    SELECT CASE
      WHEN (case_record."policy_snapshot" ->> 'warrantyMonths') ~ '^[0-9]+$'
        THEN (case_record."policy_snapshot" ->> 'warrantyMonths')::INTEGER
      ELSE NULL
    END
    FROM "after_sales_cases" AS case_record
    WHERE case_record."order_item_id" = item."id"
    ORDER BY case_record."requested_at" DESC
    LIMIT 1
  ),
  product."warranty_months"
)
FROM "products" AS product
WHERE product."id" = item."product_id";

UPDATE "pos_order_items" AS item
SET "warranty_months_at_purchase" = COALESCE(
  (
    SELECT CASE
      WHEN (case_record."policy_snapshot" ->> 'warrantyMonths') ~ '^[0-9]+$'
        THEN (case_record."policy_snapshot" ->> 'warrantyMonths')::INTEGER
      ELSE NULL
    END
    FROM "after_sales_cases" AS case_record
    WHERE case_record."pos_order_item_id" = item."id"
    ORDER BY case_record."requested_at" DESC
    LIMIT 1
  ),
  product."warranty_months"
)
FROM "products" AS product
WHERE product."id" = item."product_id";

ALTER TABLE "order_items"
  ALTER COLUMN "warranty_months_at_purchase" SET NOT NULL;

ALTER TABLE "pos_order_items"
  ALTER COLUMN "warranty_months_at_purchase" SET NOT NULL;
