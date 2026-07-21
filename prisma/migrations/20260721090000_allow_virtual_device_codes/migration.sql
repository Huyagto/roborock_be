-- Virtual device codes identify units from legacy/demo orders that have no physical receipt serial.
ALTER TABLE "product_serials"
  ALTER COLUMN "receipt_item_id" DROP NOT NULL;
