INSERT INTO "product_serials" ("serial_number", "product_id", "order_item_id", "created_at")
SELECT
  'DEV-ONL-' || LPAD(oi."id"::text, 6, '0') || '-' || LPAD((existing_serials + unit_no)::text, 2, '0'),
  oi."product_id",
  oi."id",
  NOW()
FROM "order_items" oi
JOIN "orders" o ON o."id" = oi."order_id"
CROSS JOIN LATERAL generate_series(1, GREATEST(0, oi."quantity" - (
  SELECT COUNT(*)::int FROM "product_serials" ps WHERE ps."order_item_id" = oi."id"
))) AS unit_no
CROSS JOIN LATERAL (
  SELECT COUNT(*)::int AS existing_serials FROM "product_serials" ps WHERE ps."order_item_id" = oi."id"
) AS serial_count
WHERE o."status" = 'DELIVERED'
ON CONFLICT ("serial_number") DO NOTHING;

INSERT INTO "product_serials" ("serial_number", "product_id", "pos_order_item_id", "created_at")
SELECT
  'DEV-POS-' || LPAD(poi."id"::text, 6, '0') || '-' || LPAD((existing_serials + unit_no)::text, 2, '0'),
  poi."product_id",
  poi."id",
  NOW()
FROM "pos_order_items" poi
JOIN "pos_orders" po ON po."id" = poi."pos_order_id"
CROSS JOIN LATERAL generate_series(1, GREATEST(0, poi."quantity" - (
  SELECT COUNT(*)::int FROM "product_serials" ps WHERE ps."pos_order_item_id" = poi."id"
))) AS unit_no
CROSS JOIN LATERAL (
  SELECT COUNT(*)::int AS existing_serials FROM "product_serials" ps WHERE ps."pos_order_item_id" = poi."id"
) AS serial_count
WHERE po."status" = 'COMPLETED'
ON CONFLICT ("serial_number") DO NOTHING;
