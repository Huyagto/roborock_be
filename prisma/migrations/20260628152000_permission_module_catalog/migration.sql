ALTER TABLE "permissions"
ADD COLUMN "module_key" VARCHAR(80) NOT NULL DEFAULT 'general',
ADD COLUMN "module_name" VARCHAR(120) NOT NULL DEFAULT 'General',
ADD COLUMN "action_key" VARCHAR(80) NOT NULL DEFAULT 'manage',
ADD COLUMN "sort_order" INTEGER NOT NULL DEFAULT 0;

CREATE INDEX "idx_permissions_module_sort" ON "permissions"("module_key", "sort_order");
