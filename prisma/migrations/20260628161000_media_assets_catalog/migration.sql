CREATE TABLE "media_assets" (
  "id" SERIAL NOT NULL,
  "public_path" VARCHAR(500) NOT NULL,
  "local_path" VARCHAR(500),
  "file_name" VARCHAR(255) NOT NULL,
  "media_type" "MediaType" NOT NULL DEFAULT 'IMAGE',
  "mime_type" VARCHAR(120),
  "size_bytes" INTEGER,
  "width" INTEGER,
  "height" INTEGER,
  "cloudinary_url" VARCHAR(500) NOT NULL,
  "public_id" VARCHAR(255),
  "source_refs" JSONB,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL,

  CONSTRAINT "media_assets_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "media_assets_public_path_key" ON "media_assets"("public_path");
CREATE INDEX "idx_media_assets_type" ON "media_assets"("media_type");
