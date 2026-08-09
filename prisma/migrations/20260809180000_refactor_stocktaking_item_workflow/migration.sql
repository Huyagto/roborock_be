CREATE TYPE "StocktakingItemStatus" AS ENUM (
  'UNCHECKED',
  'MATCHED',
  'DISCREPANCY',
  'RECOUNT_REQUIRED',
  'ADJUSTED'
);

ALTER TABLE "stocktaking_items"
  ALTER COLUMN "actual_quantity" DROP NOT NULL,
  ADD COLUMN "difference" INTEGER,
  ADD COLUMN "note" VARCHAR(500),
  ADD COLUMN "status" "StocktakingItemStatus" NOT NULL DEFAULT 'UNCHECKED',
  ADD COLUMN "counted_by" INTEGER,
  ADD COLUMN "counted_at" TIMESTAMP(3),
  ADD COLUMN "reviewed_by" INTEGER,
  ADD COLUMN "reviewed_at" TIMESTAMP(3),
  ADD COLUMN "review_note" VARCHAR(500),
  ADD COLUMN "inventory_updated_at_snapshot" TIMESTAMP(3),
  ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;

UPDATE "stocktaking_items" AS item
SET
  "difference" = item."actual_quantity" - item."system_quantity",
  "status" = CASE
    WHEN item."actual_quantity" = item."system_quantity"
      THEN 'MATCHED'::"StocktakingItemStatus"
    WHEN stocktaking."status" = 'POSTED'
      THEN 'ADJUSTED'::"StocktakingItemStatus"
    WHEN stocktaking."status" = 'RECOUNT_REQUIRED'
      THEN 'RECOUNT_REQUIRED'::"StocktakingItemStatus"
    ELSE 'DISCREPANCY'::"StocktakingItemStatus"
  END,
  "counted_by" = stocktaking."created_by",
  "counted_at" = stocktaking."created_at",
  "inventory_updated_at_snapshot" = COALESCE(
    (
      SELECT inventory."updated_at"
      FROM "inventories" AS inventory
      WHERE inventory."warehouse_id" = stocktaking."warehouse_id"
        AND inventory."product_id" = item."product_id"
      LIMIT 1
    ),
    stocktaking."created_at",
    CURRENT_TIMESTAMP
  )
FROM "stocktakings" AS stocktaking
WHERE stocktaking."id" = item."stocktaking_id";

UPDATE "stocktaking_items"
SET "inventory_updated_at_snapshot" = CURRENT_TIMESTAMP
WHERE "inventory_updated_at_snapshot" IS NULL;

ALTER TABLE "stocktaking_items"
  ALTER COLUMN "inventory_updated_at_snapshot" SET NOT NULL;

CREATE INDEX "idx_stocktaking_items_status"
  ON "stocktaking_items"("stocktaking_id", "status");

CREATE INDEX "idx_stocktaking_items_difference"
  ON "stocktaking_items"("stocktaking_id", "difference");

ALTER TABLE "stocktaking_items"
  ADD CONSTRAINT "stocktaking_items_counted_by_fkey"
  FOREIGN KEY ("counted_by") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "stocktaking_items"
  ADD CONSTRAINT "stocktaking_items_reviewed_by_fkey"
  FOREIGN KEY ("reviewed_by") REFERENCES "users"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
