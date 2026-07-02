ALTER TABLE "orders"
  ADD COLUMN "shipping_fee" DECIMAL(15,2) NOT NULL DEFAULT 0,
  ADD COLUMN "shipping_provider" VARCHAR(50),
  ADD COLUMN "shipping_order_code" VARCHAR(100),
  ADD COLUMN "tracking_url" VARCHAR(500);

CREATE UNIQUE INDEX "uq_orders_shipping_provider_code"
  ON "orders"("shipping_provider", "shipping_order_code")
  WHERE "shipping_order_code" IS NOT NULL;
