CREATE TYPE "CodDepositStatus" AS ENUM ('NOT_REQUIRED', 'AWAITING_PAYMENT', 'PAID', 'REVIEW_REQUIRED', 'PARTIALLY_REFUNDED', 'REFUNDED', 'FORFEITED');
CREATE TYPE "PaymentPurpose" AS ENUM ('SALE', 'COD_DEPOSIT', 'COD_BALANCE', 'DEPOSIT_REFUND');

ALTER TYPE "OrderStatus" ADD VALUE IF NOT EXISTS 'AWAITING_DEPOSIT';
ALTER TYPE "OrderStatus" ADD VALUE IF NOT EXISTS 'DELIVERY_FAILED';
ALTER TYPE "OrderStatus" ADD VALUE IF NOT EXISTS 'RETURNING_TO_WAREHOUSE';
ALTER TYPE "OrderStatus" ADD VALUE IF NOT EXISTS 'RETURNED_TO_WAREHOUSE';
ALTER TYPE "OrderStatus" ADD VALUE IF NOT EXISTS 'DEPOSIT_REVIEW';

ALTER TABLE "orders"
  ADD COLUMN "cod_deposit_provider" "PaymentProvider",
  ADD COLUMN "deposit_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN "cod_amount_due" DECIMAL(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN "deposit_status" "CodDepositStatus" NOT NULL DEFAULT 'NOT_REQUIRED',
  ADD COLUMN "delivery_failure_reason" VARCHAR(500),
  ADD COLUMN "outbound_shipping_cost" DECIMAL(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN "return_shipping_cost" DECIMAL(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN "deposit_forfeited_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN "deposit_refunded_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN "deposit_decision_by" INTEGER,
  ADD COLUMN "deposit_decision_note" VARCHAR(500);

ALTER TABLE "payments" ADD COLUMN "purpose" "PaymentPurpose" NOT NULL DEFAULT 'SALE';
ALTER TABLE "payment_attempts" ADD COLUMN "purpose" "PaymentPurpose" NOT NULL DEFAULT 'SALE';

UPDATE "orders"
SET "cod_amount_due" = "total_amount"
WHERE "payment_method" = 'COD' AND "cod_amount_due" = 0;

UPDATE "payments"
SET "purpose" = 'COD_BALANCE'
WHERE "method" = 'COD';
