-- Authentication phone belongs to the account, while profile phones remain
-- delivery-contact data. Existing duplicate test/contact numbers are assigned
-- to the earliest account only; the other accounts must verify a new number.
ALTER TABLE "users" ADD COLUMN "phone" VARCHAR(20);

WITH per_user AS (
  SELECT DISTINCT ON (p.user_id)
    p.user_id,
    NULLIF(BTRIM(p.phone), '') AS phone
  FROM profiles p
  WHERE p.phone IS NOT NULL AND BTRIM(p.phone) <> ''
  ORDER BY p.user_id, p.is_default DESC, p.id ASC
), ranked AS (
  SELECT user_id, phone, ROW_NUMBER() OVER (PARTITION BY phone ORDER BY user_id ASC) AS phone_rank
  FROM per_user
)
UPDATE users u
SET phone = ranked.phone
FROM ranked
WHERE u.id = ranked.user_id AND ranked.phone_rank = 1;

CREATE UNIQUE INDEX "users_phone_key" ON "users"("phone");

-- PostgreSQL partial uniqueness guarantees that concurrent requests cannot
-- create two default profiles for the same account.
CREATE UNIQUE INDEX "uq_profiles_one_default_per_user"
  ON "profiles"("user_id")
  WHERE "is_default" = TRUE;

-- The legacy news table is unused. KnowledgeArticle is the active article and
-- retrieval model.
DROP TABLE IF EXISTS "articles";

ALTER TABLE "after_sales_cases" ADD COLUMN "product_serial_id" INTEGER;
ALTER TABLE "after_sales_cases"
  ADD CONSTRAINT "after_sales_cases_product_serial_id_fkey"
  FOREIGN KEY ("product_serial_id") REFERENCES "product_serials"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "idx_after_sales_serial_date"
  ON "after_sales_cases"("product_serial_id", "requested_at");

UPDATE "after_sales_cases" c
SET "product_serial_id" = s.id
FROM "product_serials" s
WHERE s.product_id = c.product_id
  AND s.serial_number = COALESCE(c.actual_serial_number, c.serial_number)
  AND c.product_serial_id IS NULL;

CREATE TABLE "product_serial_service_history" (
  "id" BIGSERIAL PRIMARY KEY,
  "product_serial_id" INTEGER NOT NULL,
  "after_sales_case_id" INTEGER,
  "event_type" VARCHAR(80) NOT NULL,
  "status" VARCHAR(80),
  "service_provider" VARCHAR(200),
  "description" TEXT,
  "repair_cost" DECIMAL(15,2),
  "performed_by" INTEGER,
  "metadata" JSONB,
  "occurred_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "product_serial_service_history_product_serial_id_fkey"
    FOREIGN KEY ("product_serial_id") REFERENCES "product_serials"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "product_serial_service_history_after_sales_case_id_fkey"
    FOREIGN KEY ("after_sales_case_id") REFERENCES "after_sales_cases"("id")
    ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "idx_serial_service_history_serial_date"
  ON "product_serial_service_history"("product_serial_id", "occurred_at");
CREATE INDEX "idx_serial_service_history_case_date"
  ON "product_serial_service_history"("after_sales_case_id", "occurred_at");

INSERT INTO "product_serial_service_history" (
  "product_serial_id", "after_sales_case_id", "event_type", "status",
  "description", "occurred_at"
)
SELECT c.product_serial_id, c.id, 'CASE_CREATED', c.status::text,
       c.reason, c.requested_at
FROM "after_sales_cases" c
WHERE c.product_serial_id IS NOT NULL;

ALTER TABLE "external_repair_records" ADD COLUMN "provider_code" VARCHAR(80);
ALTER TABLE "external_repair_records" ADD COLUMN "provider_job_id" VARCHAR(120);
ALTER TABLE "external_repair_records" ADD COLUMN "provider_status" VARCHAR(60);
ALTER TABLE "external_repair_records" ADD COLUMN "provider_payload" JSONB;
