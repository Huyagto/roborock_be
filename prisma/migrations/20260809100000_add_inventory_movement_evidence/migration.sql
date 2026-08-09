ALTER TABLE "pos_orders"
  ADD COLUMN "outbound_evidence_url" VARCHAR(1000);

ALTER TABLE "orders"
  ADD COLUMN "outbound_evidence_url" VARCHAR(1000);

ALTER TABLE "transfer_movements"
  ADD COLUMN "evidence_url" VARCHAR(1000);
