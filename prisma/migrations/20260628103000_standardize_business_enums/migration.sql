-- Standardize business enums to match docs/ROBO_PREMIUM_SYSTEM_FLOW.md.

-- Warehouses must belong to a branch. Existing orphan/main warehouses are
-- attached to an inactive legacy branch so historical references are preserved.
INSERT INTO "branches" ("name", "address", "status")
SELECT 'Legacy Migrated Branch', 'Migrated branch for legacy warehouses', 'INACTIVE'
WHERE EXISTS (SELECT 1 FROM "warehouses" WHERE "branch_id" IS NULL)
  AND NOT EXISTS (SELECT 1 FROM "branches" WHERE "name" = 'Legacy Migrated Branch');

UPDATE "warehouses"
SET "branch_id" = (
  SELECT "id"
  FROM "branches"
  WHERE "name" = 'Legacy Migrated Branch'
  ORDER BY "id"
  LIMIT 1
)
WHERE "branch_id" IS NULL;

-- ProductStatus: OUT_OF_STOCK is not a product lifecycle status.
ALTER TABLE "products" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "products" ALTER COLUMN "status" TYPE TEXT USING "status"::text;
UPDATE "products" SET "status" = 'INACTIVE' WHERE "status" = 'OUT_OF_STOCK';
ALTER TYPE "ProductStatus" RENAME TO "ProductStatus_old";
CREATE TYPE "ProductStatus" AS ENUM (
  'DRAFT',
  'PENDING_REVIEW',
  'ACTIVE',
  'TEMPORARILY_HIDDEN',
  'INACTIVE',
  'DISCONTINUED'
);
ALTER TABLE "products" ALTER COLUMN "status" TYPE "ProductStatus" USING "status"::"ProductStatus";
ALTER TABLE "products" ALTER COLUMN "status" SET DEFAULT 'DRAFT';
DROP TYPE "ProductStatus_old";

-- WarehouseType: no MAIN warehouse.
ALTER TABLE "warehouses" ALTER COLUMN "type" DROP DEFAULT;
ALTER TABLE "warehouses" ALTER COLUMN "type" TYPE TEXT USING "type"::text;
UPDATE "warehouses" SET "type" = 'BRANCH' WHERE "type" = 'MAIN';
ALTER TYPE "WarehouseType" RENAME TO "WarehouseType_old";
CREATE TYPE "WarehouseType" AS ENUM ('BRANCH');
ALTER TABLE "warehouses" ALTER COLUMN "type" TYPE "WarehouseType" USING "type"::"WarehouseType";
ALTER TABLE "warehouses" ALTER COLUMN "type" SET DEFAULT 'BRANCH';
ALTER TABLE "warehouses" ALTER COLUMN "branch_id" SET NOT NULL;
DROP TYPE "WarehouseType_old";

-- InventoryTransactionType: align names with business flow.
ALTER TABLE "inventory_transactions" ALTER COLUMN "type" TYPE TEXT USING "type"::text;
UPDATE "inventory_transactions"
SET "type" = CASE "type"
  WHEN 'IMPORT' THEN 'GOODS_RECEIPT'
  WHEN 'EXPORT' THEN 'SUPPLIER_RETURN'
  WHEN 'POS_SELL' THEN 'POS_SALE'
  WHEN 'ONLINE_ORDER' THEN 'ONLINE_SALE'
  WHEN 'FAULTY_REPORT' THEN 'FAULTY_QUARANTINE'
  WHEN 'FAULTY_RESOLVE' THEN 'FAULTY_RELEASE'
  WHEN 'STOCKTAKE_ADJUST' THEN 'STOCKTAKE_ADJUSTMENT'
  ELSE "type"
END;
ALTER TYPE "InventoryTransactionType" RENAME TO "InventoryTransactionType_old";
CREATE TYPE "InventoryTransactionType" AS ENUM (
  'GOODS_RECEIPT',
  'POS_SALE',
  'ONLINE_SALE',
  'TRANSFER_OUT',
  'TRANSFER_IN',
  'CUSTOMER_RETURN_RECEIPT',
  'SUPPLIER_RETURN',
  'STOCKTAKE_ADJUSTMENT',
  'FAULTY_QUARANTINE',
  'FAULTY_RELEASE'
);
ALTER TABLE "inventory_transactions" ALTER COLUMN "type" TYPE "InventoryTransactionType" USING "type"::"InventoryTransactionType";
DROP TYPE "InventoryTransactionType_old";

-- Payment method enums: use BANK_TRANSFER consistently.
ALTER TABLE "pos_orders" ALTER COLUMN "payment_method" TYPE TEXT USING "payment_method"::text;
UPDATE "pos_orders" SET "payment_method" = 'BANK_TRANSFER' WHERE "payment_method" = 'TRANSFER';
ALTER TYPE "PosPaymentMethod" RENAME TO "PosPaymentMethod_old";
CREATE TYPE "PosPaymentMethod" AS ENUM ('CASH', 'CARD', 'BANK_TRANSFER', 'MOMO', 'VNPAY');
ALTER TABLE "pos_orders" ALTER COLUMN "payment_method" TYPE "PosPaymentMethod" USING "payment_method"::"PosPaymentMethod";
DROP TYPE "PosPaymentMethod_old";

ALTER TABLE "orders" ALTER COLUMN "payment_method" TYPE TEXT USING "payment_method"::text;
UPDATE "orders" SET "payment_method" = 'BANK_TRANSFER' WHERE "payment_method" = 'TRANSFER';
ALTER TYPE "OrderPaymentMethod" RENAME TO "OrderPaymentMethod_old";
CREATE TYPE "OrderPaymentMethod" AS ENUM ('COD', 'CARD', 'BANK_TRANSFER', 'MOMO', 'VNPAY');
ALTER TABLE "orders" ALTER COLUMN "payment_method" TYPE "OrderPaymentMethod" USING "payment_method"::"OrderPaymentMethod";
DROP TYPE "OrderPaymentMethod_old";

ALTER TABLE "payments" ALTER COLUMN "method" TYPE TEXT USING "method"::text;
UPDATE "payments" SET "method" = 'BANK_TRANSFER' WHERE "method" = 'TRANSFER';
ALTER TYPE "PaymentMethod" RENAME TO "PaymentMethod_old";
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'CARD', 'BANK_TRANSFER', 'MOMO', 'VNPAY', 'COD');
ALTER TABLE "payments" ALTER COLUMN "method" TYPE "PaymentMethod" USING "method"::"PaymentMethod";
DROP TYPE "PaymentMethod_old";

-- POS order lifecycle.
ALTER TABLE "pos_orders" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "pos_orders" ALTER COLUMN "status" TYPE TEXT USING "status"::text;
UPDATE "pos_orders" SET "status" = 'COMPLETED' WHERE "status" = 'REFUNDED';
ALTER TYPE "PosOrderStatus" RENAME TO "PosOrderStatus_old";
CREATE TYPE "PosOrderStatus" AS ENUM ('DRAFT', 'PENDING_PAYMENT', 'PAID', 'COMPLETED', 'CANCELLED');
ALTER TABLE "pos_orders" ALTER COLUMN "status" TYPE "PosOrderStatus" USING "status"::"PosOrderStatus";
ALTER TABLE "pos_orders" ALTER COLUMN "status" SET DEFAULT 'DRAFT';
DROP TYPE "PosOrderStatus_old";

-- Online order lifecycle.
ALTER TABLE "orders" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "orders" ALTER COLUMN "status" TYPE TEXT USING "status"::text;
UPDATE "orders"
SET "status" = CASE "status"
  WHEN 'PENDING' THEN 'PENDING_CONFIRMATION'
  WHEN 'PACKING' THEN 'PREPARING'
  ELSE "status"
END;
UPDATE "order_status_histories"
SET "old_status" = CASE "old_status"
  WHEN 'PENDING' THEN 'PENDING_CONFIRMATION'
  WHEN 'PACKING' THEN 'PREPARING'
  ELSE "old_status"
END,
"new_status" = CASE "new_status"
  WHEN 'PENDING' THEN 'PENDING_CONFIRMATION'
  WHEN 'PACKING' THEN 'PREPARING'
  ELSE "new_status"
END;
ALTER TYPE "OrderStatus" RENAME TO "OrderStatus_old";
CREATE TYPE "OrderStatus" AS ENUM (
  'PENDING_CONFIRMATION',
  'CONFIRMED',
  'PREPARING',
  'READY_TO_SHIP',
  'SHIPPING',
  'DELIVERED',
  'CANCELLED'
);
ALTER TABLE "orders" ALTER COLUMN "status" TYPE "OrderStatus" USING "status"::"OrderStatus";
ALTER TABLE "orders" ALTER COLUMN "status" SET DEFAULT 'PENDING_CONFIRMATION';
DROP TYPE "OrderStatus_old";

-- Payment status: use SUCCEEDED, not PAID/SUCCESS.
ALTER TABLE "payments" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "payments" ALTER COLUMN "status" TYPE TEXT USING "status"::text;
UPDATE "payments" SET "status" = 'SUCCEEDED' WHERE "status" IN ('PAID', 'SUCCESS');
ALTER TYPE "PaymentStatus" RENAME TO "PaymentStatus_old";
CREATE TYPE "PaymentStatus" AS ENUM (
  'PENDING',
  'PROCESSING',
  'SUCCEEDED',
  'FAILED',
  'CANCELLED',
  'PARTIALLY_REFUNDED',
  'REFUNDED'
);
ALTER TABLE "payments" ALTER COLUMN "status" TYPE "PaymentStatus" USING "status"::"PaymentStatus";
ALTER TABLE "payments" ALTER COLUMN "status" SET DEFAULT 'PENDING';
DROP TYPE "PaymentStatus_old";
