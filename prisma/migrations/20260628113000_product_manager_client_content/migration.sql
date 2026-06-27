CREATE TYPE "ClientContentStatus" AS ENUM ('ACTIVE', 'INACTIVE');
CREATE TYPE "WebDisplayStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'OUT_OF_STOCK');

ALTER TABLE "products"
ADD COLUMN "display_status" "WebDisplayStatus" NOT NULL DEFAULT 'ACTIVE';

ALTER TABLE "product_images"
ADD COLUMN "is_primary" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "deleted_at" TIMESTAMP(3),
ADD COLUMN "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX "idx_product_images_deleted" ON "product_images"("deleted_at");
CREATE INDEX "idx_product_images_primary" ON "product_images"("product_id", "is_primary");

UPDATE "product_images"
SET "is_primary" = true
WHERE "role" = 'THUMBNAIL';

WITH first_image AS (
  SELECT DISTINCT ON ("product_id") "id"
  FROM "product_images"
  WHERE "deleted_at" IS NULL
  ORDER BY "product_id", "sort_order" ASC, "id" ASC
)
UPDATE "product_images"
SET "is_primary" = true
WHERE "id" IN (SELECT "id" FROM first_image)
  AND NOT EXISTS (
    SELECT 1
    FROM "product_images" pi2
    WHERE pi2."product_id" = "product_images"."product_id"
      AND pi2."is_primary" = true
      AND pi2."deleted_at" IS NULL
  );

CREATE TABLE "client_banners" (
  "id" SERIAL NOT NULL,
  "page_key" VARCHAR(80) NOT NULL,
  "title" VARCHAR(240),
  "subtitle" VARCHAR(300),
  "cta_text" VARCHAR(120),
  "cta_link" VARCHAR(500),
  "desktop_image_url" VARCHAR(500),
  "mobile_image_url" VARCHAR(500),
  "alt" VARCHAR(255),
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "status" "ClientContentStatus" NOT NULL DEFAULT 'ACTIVE',
  "start_at" TIMESTAMP(3),
  "end_at" TIMESTAMP(3),
  "deleted_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "client_banners_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "idx_client_banners_page_status_sort"
ON "client_banners"("page_key", "status", "sort_order");

CREATE INDEX "idx_client_banners_deleted"
ON "client_banners"("deleted_at");

CREATE TABLE "client_videos" (
  "id" SERIAL NOT NULL,
  "page_key" VARCHAR(80),
  "section_key" VARCHAR(120) NOT NULL,
  "title" VARCHAR(240),
  "description" TEXT,
  "video_url" VARCHAR(500) NOT NULL,
  "poster_url" VARCHAR(500),
  "autoplay" BOOLEAN NOT NULL DEFAULT false,
  "muted" BOOLEAN NOT NULL DEFAULT true,
  "loop" BOOLEAN NOT NULL DEFAULT false,
  "sort_order" INTEGER NOT NULL DEFAULT 0,
  "status" "ClientContentStatus" NOT NULL DEFAULT 'ACTIVE',
  "deleted_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "client_videos_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "idx_client_videos_section_status_sort"
ON "client_videos"("section_key", "status", "sort_order");

CREATE INDEX "idx_client_videos_page_status_sort"
ON "client_videos"("page_key", "status", "sort_order");

CREATE INDEX "idx_client_videos_deleted"
ON "client_videos"("deleted_at");
