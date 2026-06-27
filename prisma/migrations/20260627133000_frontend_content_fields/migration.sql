-- CreateEnum
CREATE TYPE "StoreType" AS ENUM ('FLAGSHIP', 'AUTHORIZED', 'SERVICE_CENTER');

-- CreateEnum
CREATE TYPE "ContentStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "MediaType" AS ENUM ('IMAGE', 'VIDEO');

-- CreateEnum
CREATE TYPE "ProductImageRole" AS ENUM ('THUMBNAIL', 'GALLERY', 'HERO', 'DETAIL');

-- CreateEnum
CREATE TYPE "ProductVariantStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- AlterTable
ALTER TABLE "branches"
ADD COLUMN "city" VARCHAR(100),
ADD COLUMN "district" VARCHAR(100),
ADD COLUMN "opening_hours" VARCHAR(120),
ADD COLUMN "zalo_url" VARCHAR(500),
ADD COLUMN "map_embed_url" VARCHAR(1000),
ADD COLUMN "store_type" "StoreType" NOT NULL DEFAULT 'AUTHORIZED',
ADD COLUMN "sort_order" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "categories"
ADD COLUMN "description" TEXT,
ADD COLUMN "image_url" VARCHAR(500),
ADD COLUMN "hero_image_url" VARCHAR(500),
ADD COLUMN "hero_alt" VARCHAR(255),
ADD COLUMN "sort_order" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "status" "ContentStatus" NOT NULL DEFAULT 'PUBLISHED';

-- AlterTable
ALTER TABLE "products"
ADD COLUMN "brand" VARCHAR(100),
ADD COLUMN "badge" VARCHAR(80),
ADD COLUMN "short_description" VARCHAR(500),
ADD COLUMN "features" JSONB,
ADD COLUMN "specifications" JSONB,
ADD COLUMN "meta_title" VARCHAR(200),
ADD COLUMN "meta_description" VARCHAR(300),
ADD COLUMN "is_featured" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "sort_order" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "product_images"
ADD COLUMN "alt" VARCHAR(255),
ADD COLUMN "role" "ProductImageRole" NOT NULL DEFAULT 'GALLERY',
ADD COLUMN "width" INTEGER,
ADD COLUMN "height" INTEGER,
ADD COLUMN "mime_type" VARCHAR(100),
ADD COLUMN "size_bytes" INTEGER;

-- CreateTable
CREATE TABLE "product_variants" (
    "id" SERIAL NOT NULL,
    "product_id" INTEGER NOT NULL,
    "name" VARCHAR(120),
    "sku" VARCHAR(80),
    "color_name" VARCHAR(80),
    "color_hex" VARCHAR(20),
    "thumbnail" VARCHAR(500),
    "price_online" DECIMAL(15,2),
    "price_pos" DECIMAL(15,2),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "status" "ProductVariantStatus" NOT NULL DEFAULT 'ACTIVE',

    CONSTRAINT "product_variants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "branch_images" (
    "id" SERIAL NOT NULL,
    "branch_id" INTEGER NOT NULL,
    "image_url" VARCHAR(500) NOT NULL,
    "alt" VARCHAR(255),
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "branch_images_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pages" (
    "id" SERIAL NOT NULL,
    "key" VARCHAR(120) NOT NULL,
    "slug" VARCHAR(160),
    "title" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "meta_title" VARCHAR(200),
    "meta_description" VARCHAR(300),
    "status" "ContentStatus" NOT NULL DEFAULT 'PUBLISHED',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "page_sections" (
    "id" SERIAL NOT NULL,
    "page_id" INTEGER NOT NULL,
    "section_key" VARCHAR(120) NOT NULL,
    "eyebrow" VARCHAR(160),
    "title" VARCHAR(240),
    "subtitle" VARCHAR(300),
    "description" TEXT,
    "cta_label" VARCHAR(120),
    "cta_href" VARCHAR(500),
    "layout_variant" VARCHAR(80),
    "settings" JSONB,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "page_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "section_items" (
    "id" SERIAL NOT NULL,
    "section_id" INTEGER NOT NULL,
    "item_key" VARCHAR(120),
    "title" VARCHAR(240),
    "subtitle" VARCHAR(300),
    "body" TEXT,
    "excerpt" TEXT,
    "href" VARCHAR(500),
    "badge" VARCHAR(80),
    "badge_color" VARCHAR(20),
    "image_url" VARCHAR(500),
    "thumb_url" VARCHAR(500),
    "alt" VARCHAR(255),
    "x_position" VARCHAR(20),
    "y_position" VARCHAR(20),
    "metadata" JSONB,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "section_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "section_media" (
    "id" SERIAL NOT NULL,
    "section_id" INTEGER NOT NULL,
    "role" VARCHAR(80) NOT NULL,
    "media_type" "MediaType" NOT NULL DEFAULT 'IMAGE',
    "url" VARCHAR(500) NOT NULL,
    "poster_url" VARCHAR(500),
    "alt" VARCHAR(255),
    "width" INTEGER,
    "height" INTEGER,
    "mime_type" VARCHAR(100),
    "size_bytes" INTEGER,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "section_media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "articles" (
    "id" SERIAL NOT NULL,
    "title" VARCHAR(240) NOT NULL,
    "slug" VARCHAR(260) NOT NULL,
    "excerpt" TEXT,
    "content" TEXT,
    "category" VARCHAR(120),
    "badge_color" VARCHAR(20),
    "thumbnail" VARCHAR(500),
    "thumbnail_alt" VARCHAR(255),
    "published_at" TIMESTAMP(3),
    "status" "ContentStatus" NOT NULL DEFAULT 'DRAFT',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "articles_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_branches_location" ON "branches"("city", "district");

-- CreateIndex
CREATE INDEX "idx_branches_status_sort" ON "branches"("status", "sort_order");

-- CreateIndex
CREATE INDEX "idx_categories_status_sort" ON "categories"("status", "sort_order");

-- CreateIndex
CREATE INDEX "idx_products_featured_sort" ON "products"("is_featured", "sort_order");

-- CreateIndex
CREATE INDEX "idx_product_images_role_sort" ON "product_images"("product_id", "role", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "product_variants_sku_key" ON "product_variants"("sku");

-- CreateIndex
CREATE INDEX "idx_product_variants_product_sort" ON "product_variants"("product_id", "sort_order");

-- CreateIndex
CREATE INDEX "idx_branch_images_branch_sort" ON "branch_images"("branch_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "pages_key_key" ON "pages"("key");

-- CreateIndex
CREATE UNIQUE INDEX "pages_slug_key" ON "pages"("slug");

-- CreateIndex
CREATE INDEX "idx_pages_status" ON "pages"("status");

-- CreateIndex
CREATE UNIQUE INDEX "page_sections_page_id_section_key_key" ON "page_sections"("page_id", "section_key");

-- CreateIndex
CREATE INDEX "idx_page_sections_page_sort" ON "page_sections"("page_id", "sort_order");

-- CreateIndex
CREATE INDEX "idx_section_items_section_sort" ON "section_items"("section_id", "sort_order");

-- CreateIndex
CREATE INDEX "idx_section_media_role_sort" ON "section_media"("section_id", "role", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "articles_slug_key" ON "articles"("slug");

-- CreateIndex
CREATE INDEX "idx_articles_status_published" ON "articles"("status", "published_at");

-- AddForeignKey
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch_images" ADD CONSTRAINT "branch_images_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "page_sections" ADD CONSTRAINT "page_sections_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section_items" ADD CONSTRAINT "section_items_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "page_sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section_media" ADD CONSTRAINT "section_media_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "page_sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
