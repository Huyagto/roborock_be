-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "ChatSessionStatus" AS ENUM ('ACTIVE', 'ARCHIVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "ChatMessageRole" AS ENUM ('SYSTEM', 'USER', 'ASSISTANT', 'TOOL');

-- CreateEnum
CREATE TYPE "KnowledgeCategory" AS ENUM ('PRODUCT_GUIDE', 'PRODUCT_COMPARISON', 'ORDER_GUIDE', 'PAYMENT', 'SHIPPING', 'WARRANTY', 'RETURN_POLICY', 'TROUBLESHOOTING', 'WEBSITE_HELP', 'FAQ');

-- CreateEnum
CREATE TYPE "BranchStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "StoreType" AS ENUM ('FLAGSHIP', 'AUTHORIZED', 'SERVICE_CENTER');

-- CreateEnum
CREATE TYPE "ContentStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "MediaType" AS ENUM ('IMAGE', 'VIDEO');

-- CreateEnum
CREATE TYPE "ClientContentStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "WebDisplayStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'OUT_OF_STOCK');

-- CreateEnum
CREATE TYPE "ProductImageRole" AS ENUM ('THUMBNAIL', 'GALLERY', 'HERO', 'DETAIL');

-- CreateEnum
CREATE TYPE "ProductVariantStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'BANNED');

-- CreateEnum
CREATE TYPE "ProductStatus" AS ENUM ('DRAFT', 'PENDING_REVIEW', 'ACTIVE', 'TEMPORARILY_HIDDEN', 'INACTIVE', 'DISCONTINUED');

-- CreateEnum
CREATE TYPE "SupplierStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "WarehouseType" AS ENUM ('BRANCH');

-- CreateEnum
CREATE TYPE "InventoryTransactionType" AS ENUM ('GOODS_RECEIPT', 'POS_SALE', 'ONLINE_SALE', 'TRANSFER_OUT', 'TRANSFER_IN', 'TRANSFER_LOSS', 'TRANSFER_FOUND', 'TRANSFER_RETURN', 'CUSTOMER_RETURN_RECEIPT', 'SUPPLIER_RETURN', 'STOCKTAKE_ADJUSTMENT', 'FAULTY_QUARANTINE', 'FAULTY_RELEASE');

-- CreateEnum
CREATE TYPE "ShortageSourceType" AS ENUM ('STOCKTAKING', 'CUSTOMER_DEMAND', 'LOW_STOCK_ALERT', 'MANUAL');

-- CreateEnum
CREATE TYPE "ShortageStatus" AS ENUM ('DRAFT', 'WAITING_STORE_APPROVAL', 'STORE_APPROVED', 'OPS_REVIEWING', 'SOURCING', 'PARTIALLY_FULFILLED', 'FULFILLED', 'CLOSED', 'REJECTED', 'NEED_MORE_INFO', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ShortagePriority" AS ENUM ('LOW', 'NORMAL', 'HIGH', 'URGENT');

-- CreateEnum
CREATE TYPE "InventoryAlertType" AS ENUM ('NEGATIVE_STOCK', 'BELOW_MINIMUM', 'STOCKTAKE_SHORTAGE', 'UNFULFILLED_ORDERS');

-- CreateEnum
CREATE TYPE "InventoryAlertStatus" AS ENUM ('OPEN', 'ACKNOWLEDGED', 'LINKED_TO_REQUEST', 'RESOLVED');

-- CreateEnum
CREATE TYPE "TransferStatus" AS ENUM ('PENDING', 'APPROVED', 'SOURCE_WAREHOUSE_PICKING', 'PARTIALLY_DISPATCHED', 'DISPATCHED', 'IN_TRANSIT', 'DESTINATION_RECEIVING', 'PARTIALLY_RECEIVED', 'DISCREPANCY_REPORTED', 'REJECTED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "TransferMovementType" AS ENUM ('DISPATCH', 'RECEIPT');

-- CreateEnum
CREATE TYPE "PosPaymentMethod" AS ENUM ('CASH', 'CARD', 'BANK_TRANSFER', 'MOMO', 'VNPAY');

-- CreateEnum
CREATE TYPE "PosOrderStatus" AS ENUM ('DRAFT', 'PENDING_PAYMENT', 'PAID', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "OrderPaymentMethod" AS ENUM ('COD', 'CARD', 'BANK_TRANSFER', 'MOMO', 'ZALOPAY', 'VNPAY');

-- CreateEnum
CREATE TYPE "OrderStatus" AS ENUM ('PENDING_CONFIRMATION', 'CONFIRMED', 'PREPARING', 'READY_TO_SHIP', 'SHIPPING', 'DELIVERED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'CARD', 'BANK_TRANSFER', 'MOMO', 'ZALOPAY', 'VNPAY', 'COD');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'PROCESSING', 'SUCCEEDED', 'FAILED', 'CANCELLED', 'PARTIALLY_REFUNDED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "PaymentProvider" AS ENUM ('ZALOPAY', 'VNPAY');

-- CreateEnum
CREATE TYPE "PaymentAttemptStatus" AS ENUM ('CREATED', 'PENDING', 'SUCCEEDED', 'FAILED', 'EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "FaultyStatus" AS ENUM ('PENDING', 'REPAIRING', 'WARRANTY', 'DISPOSAL', 'DESTROYED', 'RESOLVED');

-- CreateEnum
CREATE TYPE "StocktakingStatus" AS ENUM ('DRAFT', 'COUNTING', 'SUBMITTED', 'STORE_REVIEWING', 'RECOUNT_REQUIRED', 'CONFIRMED', 'POSTED', 'REJECTED');

-- CreateEnum
CREATE TYPE "TicketType" AS ENUM ('GENERAL', 'ORDER_SUPPORT', 'PRODUCT_FAULT', 'WARRANTY', 'FEEDBACK');

-- CreateEnum
CREATE TYPE "TicketStatus" AS ENUM ('OPEN', 'SERVICE_REVIEWING', 'ESCALATED_TO_TECH', 'TECH_REVIEWING', 'WAITING_CUSTOMER', 'RESOLVED', 'CLOSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AfterSalesType" AS ENUM ('RETURN', 'EXCHANGE', 'WARRANTY');

-- CreateEnum
CREATE TYPE "AfterSalesStatus" AS ENUM ('SUBMITTED', 'SERVICE_REVIEWING', 'WAITING_CUSTOMER', 'APPROVED_FOR_RECEIPT', 'PRODUCT_RECEIVED', 'INSPECTING', 'RETURN_APPROVED', 'EXCHANGE_APPROVED', 'REPAIR_APPROVED', 'REFUND_PROCESSING', 'REPLACEMENT_PREPARING', 'REPAIRING', 'QUALITY_CHECK', 'READY_FOR_HANDOVER', 'COMPLETED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('PENDING_APPROVAL', 'APPROVED', 'PROCESSING', 'SUCCEEDED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "EvidenceType" AS ENUM ('CUSTOMER_PROOF', 'SERIAL_PHOTO', 'RECEIPT_PHOTO', 'TECH_DIAGNOSIS', 'HANDOVER', 'REFUND_PROOF');

-- CreateEnum
CREATE TYPE "SupplierReturnStatus" AS ENUM ('DRAFT', 'SUBMITTED_TO_OPS', 'OPS_REVIEWING', 'WAITING_BOD_APPROVAL', 'BOD_APPROVED', 'WAITING_SUPPLIER_RMA', 'READY_TO_PACK', 'PACKED', 'SHIPPED', 'SUPPLIER_RECEIVED', 'WAITING_SUPPLIER_RESOLUTION', 'PARTIALLY_SETTLED', 'SETTLED', 'COMPLETED', 'OPS_REJECTED', 'BOD_REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ProcurementStatus" AS ENUM ('PENDING_SUPERVISOR_APPROVAL', 'SUPERVISOR_APPROVED', 'OPS_REVIEWING', 'WAITING_BOD_APPROVAL', 'BOD_APPROVED', 'REJECTED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "PurchaseOrderStatus" AS ENUM ('DRAFT', 'SENT_TO_SUPPLIER', 'SUPPLIER_CONFIRMED', 'DELAYED', 'PARTIALLY_RECEIVED', 'FULLY_RECEIVED', 'CLOSED', 'SUPPLIER_REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "GoodsReceiptStatus" AS ENUM ('DRAFT', 'COUNTED', 'QC_PENDING', 'POSTED', 'REJECTED', 'CANCELLED');

-- CreateTable
CREATE TABLE "roles" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(50) NOT NULL,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "permissions" (
    "id" SERIAL NOT NULL,
    "key" VARCHAR(120) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "module_key" VARCHAR(80) NOT NULL DEFAULT 'general',
    "module_name" VARCHAR(120) NOT NULL DEFAULT 'General',
    "action_key" VARCHAR(80) NOT NULL DEFAULT 'manage',
    "description" VARCHAR(500),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "id" SERIAL NOT NULL,
    "role_id" INTEGER NOT NULL,
    "permission_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "role_permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "branches" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "address" VARCHAR(255) NOT NULL,
    "city" VARCHAR(100),
    "district" VARCHAR(100),
    "phone" VARCHAR(20),
    "email" VARCHAR(100),
    "opening_hours" VARCHAR(120),
    "zalo_url" VARCHAR(500),
    "map_embed_url" VARCHAR(1000),
    "store_type" "StoreType" NOT NULL DEFAULT 'AUTHORIZED',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "manager_id" INTEGER,
    "status" "BranchStatus" NOT NULL DEFAULT 'ACTIVE',
    "latitude" DECIMAL(10,7),
    "longitude" DECIMAL(10,7),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "branches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" SERIAL NOT NULL,
    "role_id" INTEGER NOT NULL,
    "full_name" VARCHAR(100) NOT NULL,
    "email" VARCHAR(100) NOT NULL,
    "password" VARCHAR(255),
    "status" "UserStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_permissions" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "permission_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_permissions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "oauth_accounts" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "provider" VARCHAR(50) NOT NULL,
    "provider_uid" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "oauth_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "token_hash" VARCHAR(255) NOT NULL,
    "user_agent" VARCHAR(255),
    "ip_address" VARCHAR(45),
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "profiles" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "phone" VARCHAR(20),
    "address" VARCHAR(255),
    "is_default" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "slug" VARCHAR(120) NOT NULL,
    "description" TEXT,
    "image_url" VARCHAR(500),
    "hero_image_url" VARCHAR(500),
    "hero_alt" VARCHAR(255),
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "status" "ContentStatus" NOT NULL DEFAULT 'PUBLISHED',
    "parent_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" SERIAL NOT NULL,
    "category_id" INTEGER NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "slug" VARCHAR(220) NOT NULL,
    "sku" VARCHAR(50) NOT NULL,
    "brand" VARCHAR(100),
    "badge" VARCHAR(80),
    "short_description" VARCHAR(500),
    "description" TEXT,
    "features" JSONB,
    "specifications" JSONB,
    "price_online" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "price_pos" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "weight" DECIMAL(8,2),
    "warranty_months" INTEGER NOT NULL DEFAULT 24,
    "thumbnail" VARCHAR(500),
    "meta_title" VARCHAR(200),
    "meta_description" VARCHAR(300),
    "is_featured" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "display_status" "WebDisplayStatus" NOT NULL DEFAULT 'ACTIVE',
    "status" "ProductStatus" NOT NULL DEFAULT 'DRAFT',
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_images" (
    "id" SERIAL NOT NULL,
    "product_id" INTEGER NOT NULL,
    "image_url" VARCHAR(500) NOT NULL,
    "alt" VARCHAR(255),
    "role" "ProductImageRole" NOT NULL DEFAULT 'GALLERY',
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "width" INTEGER,
    "height" INTEGER,
    "mime_type" VARCHAR(100),
    "size_bytes" INTEGER,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "product_images_pkey" PRIMARY KEY ("id")
);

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
CREATE TABLE "suppliers" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "contact_name" VARCHAR(100),
    "phone" VARCHAR(20),
    "email" VARCHAR(100),
    "address" VARCHAR(255),
    "status" "SupplierStatus" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warehouses" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "branch_id" INTEGER NOT NULL,
    "type" "WarehouseType" NOT NULL DEFAULT 'BRANCH',

    CONSTRAINT "warehouses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventories" (
    "id" SERIAL NOT NULL,
    "warehouse_id" INTEGER NOT NULL,
    "product_id" INTEGER NOT NULL,
    "available_quantity" INTEGER NOT NULL DEFAULT 0,
    "faulty_quantity" INTEGER NOT NULL DEFAULT 0,
    "reserved_quantity" INTEGER NOT NULL DEFAULT 0,
    "in_transit_quantity" INTEGER NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "inventories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_transactions" (
    "id" SERIAL NOT NULL,
    "warehouse_id" INTEGER NOT NULL,
    "product_id" INTEGER NOT NULL,
    "type" "InventoryTransactionType" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "import_receipt_id" INTEGER,
    "transfer_request_id" INTEGER,
    "pos_order_id" INTEGER,
    "online_order_id" INTEGER,
    "faulty_product_id" INTEGER,
    "stocktaking_id" INTEGER,
    "created_by" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_shortage_requests" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "branch_id" INTEGER NOT NULL,
    "warehouse_id" INTEGER NOT NULL,
    "source_type" "ShortageSourceType" NOT NULL,
    "status" "ShortageStatus" NOT NULL DEFAULT 'DRAFT',
    "priority" "ShortagePriority" NOT NULL DEFAULT 'NORMAL',
    "requested_by" INTEGER NOT NULL,
    "store_approved_by" INTEGER,
    "ops_assigned_to" INTEGER,
    "reason" TEXT,
    "note" TEXT,
    "required_at" TIMESTAMP(3),
    "approved_at" TIMESTAMP(3),
    "resolved_at" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "stock_shortage_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_shortage_items" (
    "id" SERIAL NOT NULL,
    "shortage_request_id" INTEGER NOT NULL,
    "product_id" INTEGER NOT NULL,
    "system_quantity_snapshot" INTEGER NOT NULL,
    "actual_quantity_snapshot" INTEGER,
    "open_demand_quantity" INTEGER NOT NULL DEFAULT 0,
    "requested_quantity" INTEGER NOT NULL,
    "approved_quantity" INTEGER NOT NULL DEFAULT 0,
    "allocated_quantity" INTEGER NOT NULL DEFAULT 0,
    "received_quantity" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "stock_shortage_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_shortage_histories" (
    "id" SERIAL NOT NULL,
    "shortage_request_id" INTEGER NOT NULL,
    "from_status" "ShortageStatus",
    "to_status" "ShortageStatus" NOT NULL,
    "changed_by" INTEGER NOT NULL,
    "note" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_shortage_histories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_alerts" (
    "id" SERIAL NOT NULL,
    "warehouse_id" INTEGER NOT NULL,
    "product_id" INTEGER NOT NULL,
    "shortage_request_id" INTEGER,
    "type" "InventoryAlertType" NOT NULL,
    "status" "InventoryAlertStatus" NOT NULL DEFAULT 'OPEN',
    "detected_quantity" INTEGER NOT NULL,
    "threshold" INTEGER NOT NULL DEFAULT 0,
    "detected_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMP(3),

    CONSTRAINT "inventory_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_receipts" (
    "id" SERIAL NOT NULL,
    "warehouse_id" INTEGER NOT NULL,
    "supplier_id" INTEGER NOT NULL,
    "created_by" INTEGER NOT NULL,
    "note" TEXT,
    "supplier_invoice_number" VARCHAR(120),
    "supplier_invoice_date" DATE,
    "shipping_cost" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "other_cost" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "purchase_order_id" INTEGER,
    "receipt_code" VARCHAR(120),
    "status" "GoodsReceiptStatus" NOT NULL DEFAULT 'POSTED',
    "received_at" TIMESTAMP(3),
    "posted_at" TIMESTAMP(3),

    CONSTRAINT "import_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_receipt_evidence" (
    "id" SERIAL NOT NULL,
    "receipt_id" INTEGER NOT NULL,
    "type" VARCHAR(80) NOT NULL,
    "url" VARCHAR(1000) NOT NULL,
    "uploaded_by" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "import_receipt_evidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_receipt_items" (
    "id" SERIAL NOT NULL,
    "receipt_id" INTEGER NOT NULL,
    "product_id" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "accepted_quantity" INTEGER,
    "rejected_quantity" INTEGER NOT NULL DEFAULT 0,
    "import_price" DECIMAL(15,2) NOT NULL,
    "landed_unit_cost" DECIMAL(15,2),
    "lot_number" VARCHAR(120),
    "serial_numbers" JSONB,

    CONSTRAINT "import_receipt_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_serials" (
    "id" SERIAL NOT NULL,
    "serial_number" VARCHAR(160) NOT NULL,
    "product_id" INTEGER NOT NULL,
    "receipt_item_id" INTEGER NOT NULL,
    "order_item_id" INTEGER,
    "pos_order_item_id" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_serials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transfer_requests" (
    "id" SERIAL NOT NULL,
    "from_warehouse_id" INTEGER NOT NULL,
    "to_warehouse_id" INTEGER NOT NULL,
    "requested_by" INTEGER NOT NULL,
    "approved_by" INTEGER,
    "dispatched_by" INTEGER,
    "received_by" INTEGER,
    "status" "TransferStatus" NOT NULL DEFAULT 'PENDING',
    "note" TEXT,
    "received_at" TIMESTAMP(3),
    "dispatched_at" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transfer_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transfer_discrepancies" (
    "id" SERIAL NOT NULL,
    "transfer_request_id" INTEGER NOT NULL,
    "reported_by" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "item_snapshot" JSONB NOT NULL,
    "status" VARCHAR(30) NOT NULL DEFAULT 'OPEN',
    "resolved_by" INTEGER,
    "resolution" TEXT,
    "resolution_type" VARCHAR(40),
    "resolution_items" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMP(3),

    CONSTRAINT "transfer_discrepancies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transfer_request_items" (
    "id" SERIAL NOT NULL,
    "request_id" INTEGER NOT NULL,
    "product_id" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "approved_quantity" INTEGER NOT NULL DEFAULT 0,
    "dispatched_quantity" INTEGER NOT NULL DEFAULT 0,
    "received_quantity" INTEGER NOT NULL DEFAULT 0,
    "damaged_quantity" INTEGER NOT NULL DEFAULT 0,
    "missing_quantity" INTEGER NOT NULL DEFAULT 0,
    "committed_quantity" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "transfer_request_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transfer_movements" (
    "id" SERIAL NOT NULL,
    "transfer_request_id" INTEGER NOT NULL,
    "type" "TransferMovementType" NOT NULL,
    "idempotency_key" VARCHAR(120) NOT NULL,
    "actor_id" INTEGER NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transfer_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transfer_movement_items" (
    "id" SERIAL NOT NULL,
    "movement_id" INTEGER NOT NULL,
    "product_id" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "damaged_quantity" INTEGER NOT NULL DEFAULT 0,
    "missing_quantity" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "transfer_movement_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "branch_staffs" (
    "id" SERIAL NOT NULL,
    "branch_id" INTEGER NOT NULL,
    "staff_id" INTEGER NOT NULL,
    "assigned_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "branch_staffs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pos_orders" (
    "id" SERIAL NOT NULL,
    "branch_id" INTEGER NOT NULL,
    "staff_id" INTEGER NOT NULL,
    "customer_id" INTEGER,
    "total_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "payment_method" "PosPaymentMethod" NOT NULL,
    "status" "PosOrderStatus" NOT NULL DEFAULT 'DRAFT',
    "note" VARCHAR(500),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pos_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pos_order_items" (
    "id" SERIAL NOT NULL,
    "pos_order_id" INTEGER NOT NULL,
    "product_id" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "price" DECIMAL(15,2) NOT NULL,

    CONSTRAINT "pos_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "carts" (
    "id" SERIAL NOT NULL,
    "customer_id" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "carts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cart_items" (
    "id" SERIAL NOT NULL,
    "cart_id" INTEGER NOT NULL,
    "product_id" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "cart_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" SERIAL NOT NULL,
    "order_code" VARCHAR(32) NOT NULL,
    "customer_id" INTEGER NOT NULL,
    "branch_id" INTEGER NOT NULL,
    "assigned_staff_id" INTEGER,
    "shipping_address" VARCHAR(500) NOT NULL,
    "payment_method" "OrderPaymentMethod" NOT NULL,
    "status" "OrderStatus" NOT NULL DEFAULT 'PENDING_CONFIRMATION',
    "total_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "shipping_fee" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "shipping_provider" VARCHAR(50),
    "shipping_order_code" VARCHAR(100),
    "tracking_url" VARCHAR(500),
    "tracking_number" VARCHAR(100),
    "note" VARCHAR(500),
    "confirmed_at" TIMESTAMP(3),
    "packed_at" TIMESTAMP(3),
    "shipped_at" TIMESTAMP(3),
    "delivered_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_items" (
    "id" SERIAL NOT NULL,
    "order_id" INTEGER NOT NULL,
    "product_id" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "price" DECIMAL(15,2) NOT NULL,
    "proposed_quantity" INTEGER NOT NULL DEFAULT 0,
    "allocated_quantity" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_allocations" (
    "id" SERIAL NOT NULL,
    "warehouse_id" INTEGER NOT NULL,
    "product_id" INTEGER NOT NULL,
    "order_item_id" INTEGER NOT NULL,
    "source_type" VARCHAR(30) NOT NULL,
    "source_id" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "status" VARCHAR(30) NOT NULL DEFAULT 'PROPOSED',
    "confirmed_by" INTEGER,
    "confirmed_at" TIMESTAMP(3),
    "cancelled_by" INTEGER,
    "cancelled_at" TIMESTAMP(3),
    "note" VARCHAR(500),
    "consumed_at" TIMESTAMP(3),
    "released_at" TIMESTAMP(3),
    "release_reason" VARCHAR(200),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "inventory_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payments" (
    "id" SERIAL NOT NULL,
    "order_id" INTEGER,
    "pos_order_id" INTEGER,
    "method" "PaymentMethod" NOT NULL,
    "amount" DECIMAL(15,2) NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "transaction_code" VARCHAR(100),
    "paid_at" TIMESTAMP(3),

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_attempts" (
    "id" SERIAL NOT NULL,
    "order_id" INTEGER NOT NULL,
    "payment_id" INTEGER,
    "provider" "PaymentProvider" NOT NULL,
    "amount" DECIMAL(15,2) NOT NULL,
    "status" "PaymentAttemptStatus" NOT NULL DEFAULT 'CREATED',
    "idempotency_key" VARCHAR(120) NOT NULL,
    "provider_reference" VARCHAR(150),
    "provider_transaction" VARCHAR(150),
    "checkout_url" TEXT,
    "description" VARCHAR(255),
    "failure_code" VARCHAR(100),
    "failure_message" VARCHAR(500),
    "provider_payload" JSONB,
    "expires_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "last_reconciled_at" TIMESTAMP(3),
    "reconciliation_failures" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_reconciliation_runs" (
    "id" SERIAL NOT NULL,
    "trigger" VARCHAR(20) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'RUNNING',
    "scanned" INTEGER NOT NULL DEFAULT 0,
    "reconciled" INTEGER NOT NULL DEFAULT 0,
    "expired" INTEGER NOT NULL DEFAULT 0,
    "provider_errors" INTEGER NOT NULL DEFAULT 0,
    "pending" INTEGER NOT NULL DEFAULT 0,
    "error_message" VARCHAR(500),
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "payment_reconciliation_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_callback_events" (
    "id" SERIAL NOT NULL,
    "attempt_id" INTEGER,
    "provider" "PaymentProvider" NOT NULL,
    "event_key" VARCHAR(180) NOT NULL,
    "payload" JSONB NOT NULL,
    "valid" BOOLEAN NOT NULL,
    "processed" BOOLEAN NOT NULL DEFAULT false,
    "result" VARCHAR(100),
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMP(3),

    CONSTRAINT "payment_callback_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_status_histories" (
    "id" SERIAL NOT NULL,
    "order_id" INTEGER NOT NULL,
    "old_status" VARCHAR(50),
    "new_status" VARCHAR(50) NOT NULL,
    "changed_by" INTEGER NOT NULL,
    "changed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "order_status_histories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "faulty_products" (
    "id" SERIAL NOT NULL,
    "warehouse_id" INTEGER NOT NULL,
    "product_id" INTEGER NOT NULL,
    "reported_by" INTEGER NOT NULL,
    "resolved_by" INTEGER,
    "quantity" INTEGER NOT NULL,
    "after_sales_case_id" INTEGER,
    "reason" TEXT NOT NULL,
    "status" "FaultyStatus" NOT NULL DEFAULT 'PENDING',
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "faulty_products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_tickets" (
    "id" SERIAL NOT NULL,
    "customer_id" INTEGER,
    "branch_id" INTEGER,
    "order_id" INTEGER,
    "pos_order_id" INTEGER,
    "product_id" INTEGER,
    "assigned_service_id" INTEGER,
    "assigned_tech_id" INTEGER,
    "resolved_by" INTEGER,
    "type" "TicketType" NOT NULL DEFAULT 'GENERAL',
    "status" "TicketStatus" NOT NULL DEFAULT 'OPEN',
    "subject" VARCHAR(200) NOT NULL,
    "message" TEXT NOT NULL,
    "resolution" TEXT,
    "source" VARCHAR(100),
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "resolved_at" TIMESTAMP(3),

    CONSTRAINT "customer_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "after_sales_cases" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "ticket_id" INTEGER,
    "customer_id" INTEGER NOT NULL,
    "branch_id" INTEGER NOT NULL,
    "order_id" INTEGER,
    "pos_order_id" INTEGER,
    "order_item_id" INTEGER,
    "pos_order_item_id" INTEGER,
    "product_id" INTEGER NOT NULL,
    "type" "AfterSalesType" NOT NULL,
    "component_type" VARCHAR(30) NOT NULL DEFAULT 'MAIN_DEVICE',
    "status" "AfterSalesStatus" NOT NULL DEFAULT 'SUBMITTED',
    "requested_quantity" INTEGER NOT NULL,
    "accepted_quantity" INTEGER NOT NULL DEFAULT 0,
    "serial_number" VARCHAR(120),
    "reason" TEXT NOT NULL,
    "policy_snapshot" JSONB,
    "assigned_service_id" INTEGER,
    "assigned_tech_id" INTEGER,
    "approved_by" INTEGER,
    "received_by" INTEGER,
    "completed_by" INTEGER,
    "resolution_type" VARCHAR(80),
    "resolution_note" TEXT,
    "rejection_reason_code" VARCHAR(50),
    "inspection_due_at" TIMESTAMP(3),
    "resolution_due_at" TIMESTAMP(3),
    "customer_notified_at" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "requested_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approved_at" TIMESTAMP(3),
    "received_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "after_sales_cases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "after_sales_histories" (
    "id" SERIAL NOT NULL,
    "case_id" INTEGER NOT NULL,
    "from_status" "AfterSalesStatus",
    "to_status" "AfterSalesStatus" NOT NULL,
    "changed_by" INTEGER NOT NULL,
    "note" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "after_sales_histories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "after_sales_refunds" (
    "id" SERIAL NOT NULL,
    "case_id" INTEGER NOT NULL,
    "payment_id" INTEGER,
    "amount" DECIMAL(15,2) NOT NULL,
    "status" "RefundStatus" NOT NULL DEFAULT 'PENDING_APPROVAL',
    "idempotency_key" VARCHAR(120) NOT NULL,
    "approved_by" INTEGER,
    "processed_by" INTEGER,
    "transaction_code" VARCHAR(100),
    "processed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "after_sales_refunds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "after_sales_evidence" (
    "id" SERIAL NOT NULL,
    "case_id" INTEGER NOT NULL,
    "type" "EvidenceType" NOT NULL,
    "url" VARCHAR(1000) NOT NULL,
    "uploaded_by" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "after_sales_evidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "replacement_order_links" (
    "id" SERIAL NOT NULL,
    "case_id" INTEGER NOT NULL,
    "replacement_order_id" INTEGER,
    "replacement_pos_order_id" INTEGER,
    "price_difference" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "created_by" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "replacement_order_links_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_return_cases" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "supplier_id" INTEGER NOT NULL,
    "warehouse_id" INTEGER NOT NULL,
    "status" "SupplierReturnStatus" NOT NULL DEFAULT 'DRAFT',
    "requested_by" INTEGER NOT NULL,
    "ops_reviewed_by" INTEGER,
    "bod_approved_by" INTEGER,
    "packed_by" INTEGER,
    "shipped_by" INTEGER,
    "completed_by" INTEGER,
    "supplier_rma_code" VARCHAR(100),
    "tracking_number" VARCHAR(100),
    "reason" TEXT,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "supplier_return_cases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_return_evidence" (
    "id" SERIAL NOT NULL,
    "case_id" INTEGER NOT NULL,
    "type" VARCHAR(80) NOT NULL,
    "url" VARCHAR(1000) NOT NULL,
    "uploaded_by" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_return_evidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_return_items" (
    "id" SERIAL NOT NULL,
    "case_id" INTEGER NOT NULL,
    "faulty_product_id" INTEGER NOT NULL,
    "product_id" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "approved_quantity" INTEGER NOT NULL DEFAULT 0,
    "settlement_type" VARCHAR(80),
    "settlement_amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "replacement_received_quantity" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "supplier_return_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_return_settlements" (
    "id" SERIAL NOT NULL,
    "supplier_return_item_id" INTEGER NOT NULL,
    "type" VARCHAR(30) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "amount" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "replacement_received_quantity" INTEGER NOT NULL DEFAULT 0,
    "reference_code" VARCHAR(120),
    "recorded_by" INTEGER NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_return_settlements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_return_histories" (
    "id" SERIAL NOT NULL,
    "case_id" INTEGER NOT NULL,
    "from_status" "SupplierReturnStatus",
    "to_status" "SupplierReturnStatus" NOT NULL,
    "changed_by" INTEGER NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_return_histories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "procurement_requests" (
    "id" SERIAL NOT NULL,
    "warehouse_id" INTEGER NOT NULL,
    "supplier_id" INTEGER,
    "requested_by" INTEGER NOT NULL,
    "supervisor_approved_by" INTEGER,
    "ops_reviewed_by" INTEGER,
    "bod_approved_by" INTEGER,
    "import_receipt_id" INTEGER,
    "status" "ProcurementStatus" NOT NULL DEFAULT 'PENDING_SUPERVISOR_APPROVAL',
    "note" TEXT,
    "sourcing_snapshot" JSONB,
    "sourcing_decision" VARCHAR(50),
    "sourcing_justification" TEXT,
    "shortage_request_ids" JSONB,
    "sourced_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "supervisor_approved_at" TIMESTAMP(3),
    "ops_reviewed_at" TIMESTAMP(3),
    "bod_approved_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "procurement_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "procurement_request_items" (
    "id" SERIAL NOT NULL,
    "request_id" INTEGER NOT NULL,
    "product_id" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "estimated_import_price" DECIMAL(15,2) NOT NULL DEFAULT 0,

    CONSTRAINT "procurement_request_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_orders" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "procurement_request_id" INTEGER NOT NULL,
    "supplier_id" INTEGER NOT NULL,
    "warehouse_id" INTEGER NOT NULL,
    "status" "PurchaseOrderStatus" NOT NULL DEFAULT 'DRAFT',
    "ordered_by" INTEGER NOT NULL,
    "supplier_order_code" VARCHAR(100),
    "expected_at" TIMESTAMP(3),
    "ordered_at" TIMESTAMP(3),
    "confirmed_at" TIMESTAMP(3),
    "closed_at" TIMESTAMP(3),
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_items" (
    "id" SERIAL NOT NULL,
    "purchase_order_id" INTEGER NOT NULL,
    "product_id" INTEGER NOT NULL,
    "ordered_quantity" INTEGER NOT NULL,
    "received_quantity" INTEGER NOT NULL DEFAULT 0,
    "rejected_quantity" INTEGER NOT NULL DEFAULT 0,
    "unit_price" DECIMAL(15,2) NOT NULL DEFAULT 0,

    CONSTRAINT "purchase_order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stocktakings" (
    "id" SERIAL NOT NULL,
    "warehouse_id" INTEGER NOT NULL,
    "created_by" INTEGER NOT NULL,
    "confirmed_by" INTEGER,
    "confirmed_at" TIMESTAMP(3),
    "submitted_at" TIMESTAMP(3),
    "reviewed_by" INTEGER,
    "reviewed_at" TIMESTAMP(3),
    "posted_by" INTEGER,
    "posted_at" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "status" "StocktakingStatus" NOT NULL DEFAULT 'DRAFT',
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stocktakings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stocktaking_items" (
    "id" SERIAL NOT NULL,
    "stocktaking_id" INTEGER NOT NULL,
    "product_id" INTEGER NOT NULL,
    "system_quantity" INTEGER NOT NULL,
    "actual_quantity" INTEGER NOT NULL,

    CONSTRAINT "stocktaking_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" BIGSERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "module" VARCHAR(50) NOT NULL,
    "action" VARCHAR(50) NOT NULL,
    "description" TEXT,
    "old_value" JSONB,
    "new_value" JSONB,
    "ip_address" VARCHAR(45),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "message" TEXT NOT NULL,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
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

-- CreateTable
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

-- CreateTable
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

-- CreateTable
CREATE TABLE "chat_sessions" (
    "id" SERIAL NOT NULL,
    "public_id" VARCHAR(50) NOT NULL,
    "customer_id" INTEGER,
    "title" VARCHAR(200),
    "status" "ChatSessionStatus" NOT NULL DEFAULT 'ACTIVE',
    "locale" VARCHAR(20),
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "chat_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_messages" (
    "id" SERIAL NOT NULL,
    "public_id" VARCHAR(50) NOT NULL,
    "session_id" INTEGER NOT NULL,
    "role" "ChatMessageRole" NOT NULL,
    "content" TEXT NOT NULL,
    "intent" VARCHAR(80),
    "actions" JSONB,
    "sources" JSONB,
    "tool_calls" JSONB,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "knowledge_articles" (
    "id" SERIAL NOT NULL,
    "slug" VARCHAR(260) NOT NULL,
    "title" VARCHAR(240) NOT NULL,
    "summary" TEXT,
    "content" TEXT NOT NULL,
    "category" "KnowledgeCategory" NOT NULL,
    "status" "ContentStatus" NOT NULL DEFAULT 'DRAFT',
    "tags" JSONB,
    "metadata" JSONB,
    "source_url" VARCHAR(500),
    "reindex_needed" BOOLEAN NOT NULL DEFAULT true,
    "indexed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "knowledge_articles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "knowledge_chunks" (
    "id" SERIAL NOT NULL,
    "article_id" INTEGER NOT NULL,
    "chunk_index" INTEGER NOT NULL,
    "heading" VARCHAR(240),
    "content" TEXT NOT NULL,
    "content_hash" VARCHAR(120) NOT NULL,
    "token_count" INTEGER NOT NULL DEFAULT 0,
    "embedding" JSONB,
    "search_text" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "knowledge_chunks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partners" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "contact_name" VARCHAR(100),
    "phone" VARCHAR(20),
    "email" VARCHAR(100),
    "type" VARCHAR(50) NOT NULL DEFAULT 'AGENCY',
    "status" VARCHAR(50) NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "partners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "campaigns" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "partner_id" INTEGER,
    "budget" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "status" VARCHAR(50) NOT NULL DEFAULT 'DRAFT',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "contracts" (
    "id" SERIAL NOT NULL,
    "partner_id" INTEGER NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "value" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "status" VARCHAR(50) NOT NULL DEFAULT 'PENDING',
    "signed_date" DATE,
    "created_by" INTEGER NOT NULL,
    "approved_by" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "contracts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leads" (
    "id" SERIAL NOT NULL,
    "campaign_id" INTEGER,
    "name" VARCHAR(100) NOT NULL,
    "phone" VARCHAR(20),
    "email" VARCHAR(100),
    "status" VARCHAR(50) NOT NULL DEFAULT 'NEW',
    "source" VARCHAR(100),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "leads_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "diagnostic_results" (
    "id" SERIAL NOT NULL,
    "faulty_product_id" INTEGER NOT NULL,
    "technician_id" INTEGER NOT NULL,
    "issue" VARCHAR(500) NOT NULL,
    "action_taken" TEXT,
    "status" VARCHAR(50) NOT NULL DEFAULT 'COMPLETED',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "diagnostic_results_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "parts" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "sku" VARCHAR(100) NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "price" DECIMAL(15,2) NOT NULL DEFAULT 0,
    "status" VARCHAR(50) NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "parts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "password_reset_codes" (
    "id" SERIAL NOT NULL,
    "user_id" INTEGER NOT NULL,
    "code_hash" VARCHAR(255) NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_reset_codes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "roles_name_key" ON "roles"("name");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_key_key" ON "permissions"("key");

-- CreateIndex
CREATE INDEX "idx_permissions_module_sort" ON "permissions"("module_key", "sort_order");

-- CreateIndex
CREATE INDEX "idx_role_permissions_permission" ON "role_permissions"("permission_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_role_permissions_role_permission" ON "role_permissions"("role_id", "permission_id");

-- CreateIndex
CREATE INDEX "idx_branches_location" ON "branches"("city", "district");

-- CreateIndex
CREATE INDEX "idx_branches_status_sort" ON "branches"("status", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "idx_user_permissions_permission" ON "user_permissions"("permission_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_user_permissions_user_permission" ON "user_permissions"("user_id", "permission_id");

-- CreateIndex
CREATE INDEX "idx_oauth_user" ON "oauth_accounts"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "oauth_accounts_provider_provider_uid_key" ON "oauth_accounts"("provider", "provider_uid");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "refresh_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "idx_refresh_tokens_user_revoked" ON "refresh_tokens"("user_id", "revoked_at");

-- CreateIndex
CREATE INDEX "idx_refresh_tokens_expires" ON "refresh_tokens"("expires_at");

-- CreateIndex
CREATE INDEX "idx_profiles_user" ON "profiles"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "categories_slug_key" ON "categories"("slug");

-- CreateIndex
CREATE INDEX "idx_categories_status_sort" ON "categories"("status", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "products_slug_key" ON "products"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "products_sku_key" ON "products"("sku");

-- CreateIndex
CREATE INDEX "idx_products_status" ON "products"("status");

-- CreateIndex
CREATE INDEX "idx_products_category" ON "products"("category_id");

-- CreateIndex
CREATE INDEX "idx_products_featured_sort" ON "products"("is_featured", "sort_order");

-- CreateIndex
CREATE INDEX "idx_product_images_product" ON "product_images"("product_id");

-- CreateIndex
CREATE INDEX "idx_product_images_role_sort" ON "product_images"("product_id", "role", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "product_variants_sku_key" ON "product_variants"("sku");

-- CreateIndex
CREATE INDEX "idx_product_variants_product_sort" ON "product_variants"("product_id", "sort_order");

-- CreateIndex
CREATE INDEX "idx_branch_images_branch_sort" ON "branch_images"("branch_id", "sort_order");

-- CreateIndex
CREATE INDEX "idx_warehouses_branch" ON "warehouses"("branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "warehouses_branch_id_name_key" ON "warehouses"("branch_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "inventories_warehouse_id_product_id_key" ON "inventories"("warehouse_id", "product_id");

-- CreateIndex
CREATE INDEX "idx_inv_tx_warehouse_date" ON "inventory_transactions"("warehouse_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_inv_tx_product" ON "inventory_transactions"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_shortage_requests_code_key" ON "stock_shortage_requests"("code");

-- CreateIndex
CREATE INDEX "idx_shortage_branch_status" ON "stock_shortage_requests"("branch_id", "status");

-- CreateIndex
CREATE INDEX "idx_shortage_warehouse_status" ON "stock_shortage_requests"("warehouse_id", "status");

-- CreateIndex
CREATE INDEX "idx_shortage_items_product" ON "stock_shortage_items"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_shortage_items_shortage_request_id_product_id_key" ON "stock_shortage_items"("shortage_request_id", "product_id");

-- CreateIndex
CREATE INDEX "idx_shortage_history_request_date" ON "stock_shortage_histories"("shortage_request_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_inventory_alert_warehouse_status" ON "inventory_alerts"("warehouse_id", "status");

-- CreateIndex
CREATE INDEX "idx_inventory_alert_product_status" ON "inventory_alerts"("product_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "import_receipts_receipt_code_key" ON "import_receipts"("receipt_code");

-- CreateIndex
CREATE INDEX "idx_import_receipts_warehouse" ON "import_receipts"("warehouse_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_import_receipt_supplier_invoice" ON "import_receipts"("supplier_id", "supplier_invoice_number");

-- CreateIndex
CREATE INDEX "idx_import_receipt_evidence" ON "import_receipt_evidence"("receipt_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "import_receipt_items_receipt_id_product_id_key" ON "import_receipt_items"("receipt_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "product_serials_serial_number_key" ON "product_serials"("serial_number");

-- CreateIndex
CREATE INDEX "idx_product_serial_product" ON "product_serials"("product_id");

-- CreateIndex
CREATE INDEX "idx_product_serial_order_item" ON "product_serials"("order_item_id");

-- CreateIndex
CREATE INDEX "idx_product_serial_pos_order_item" ON "product_serials"("pos_order_item_id");

-- CreateIndex
CREATE INDEX "idx_transfer_status" ON "transfer_requests"("status");

-- CreateIndex
CREATE INDEX "idx_transfer_discrepancy_status" ON "transfer_discrepancies"("transfer_request_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "transfer_request_items_request_id_product_id_key" ON "transfer_request_items"("request_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "transfer_movements_idempotency_key_key" ON "transfer_movements"("idempotency_key");

-- CreateIndex
CREATE INDEX "idx_transfer_movement_request_date" ON "transfer_movements"("transfer_request_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "transfer_movement_items_movement_id_product_id_key" ON "transfer_movement_items"("movement_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "branch_staffs_branch_id_staff_id_key" ON "branch_staffs"("branch_id", "staff_id");

-- CreateIndex
CREATE INDEX "idx_pos_orders_branch_date" ON "pos_orders"("branch_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_pos_orders_customer" ON "pos_orders"("customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "cart_items_cart_id_product_id_key" ON "cart_items"("cart_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_orders_code" ON "orders"("order_code");

-- CreateIndex
CREATE INDEX "idx_orders_customer" ON "orders"("customer_id");

-- CreateIndex
CREATE INDEX "idx_orders_branch_status" ON "orders"("branch_id", "status");

-- CreateIndex
CREATE INDEX "idx_orders_staff" ON "orders"("assigned_staff_id");

-- CreateIndex
CREATE INDEX "idx_orders_created" ON "orders"("created_at");

-- CreateIndex
CREATE INDEX "idx_allocation_warehouse_product_status" ON "inventory_allocations"("warehouse_id", "product_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_allocations_source_type_source_id_order_item_id_key" ON "inventory_allocations"("source_type", "source_id", "order_item_id");

-- CreateIndex
CREATE INDEX "idx_payments_order" ON "payments"("order_id");

-- CreateIndex
CREATE INDEX "idx_payments_pos_order" ON "payments"("pos_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_attempts_payment_id_key" ON "payment_attempts"("payment_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_attempts_idempotency_key_key" ON "payment_attempts"("idempotency_key");

-- CreateIndex
CREATE INDEX "idx_payment_attempts_order_date" ON "payment_attempts"("order_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_payment_attempts_provider_ref" ON "payment_attempts"("provider", "provider_reference");

-- CreateIndex
CREATE INDEX "idx_payment_attempts_status_updated" ON "payment_attempts"("status", "updated_at");

-- CreateIndex
CREATE INDEX "idx_payment_reconciliation_runs_started" ON "payment_reconciliation_runs"("started_at");

-- CreateIndex
CREATE INDEX "idx_payment_callback_attempt" ON "payment_callback_events"("attempt_id");

-- CreateIndex
CREATE UNIQUE INDEX "payment_callback_events_provider_event_key_key" ON "payment_callback_events"("provider", "event_key");

-- CreateIndex
CREATE INDEX "idx_order_status_histories_order" ON "order_status_histories"("order_id");

-- CreateIndex
CREATE UNIQUE INDEX "faulty_products_after_sales_case_id_key" ON "faulty_products"("after_sales_case_id");

-- CreateIndex
CREATE INDEX "idx_faulty_warehouse" ON "faulty_products"("warehouse_id");

-- CreateIndex
CREATE INDEX "idx_faulty_status" ON "faulty_products"("status");

-- CreateIndex
CREATE INDEX "idx_customer_tickets_branch_status" ON "customer_tickets"("branch_id", "status");

-- CreateIndex
CREATE INDEX "idx_customer_tickets_customer_date" ON "customer_tickets"("customer_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_customer_tickets_type_status" ON "customer_tickets"("type", "status");

-- CreateIndex
CREATE UNIQUE INDEX "after_sales_cases_code_key" ON "after_sales_cases"("code");

-- CreateIndex
CREATE UNIQUE INDEX "after_sales_cases_ticket_id_key" ON "after_sales_cases"("ticket_id");

-- CreateIndex
CREATE INDEX "idx_after_sales_branch_status" ON "after_sales_cases"("branch_id", "status");

-- CreateIndex
CREATE INDEX "idx_after_sales_customer_date" ON "after_sales_cases"("customer_id", "requested_at");

-- CreateIndex
CREATE INDEX "idx_after_sales_history" ON "after_sales_histories"("case_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "after_sales_refunds_idempotency_key_key" ON "after_sales_refunds"("idempotency_key");

-- CreateIndex
CREATE INDEX "idx_after_sales_evidence" ON "after_sales_evidence"("case_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "replacement_order_links_case_id_key" ON "replacement_order_links"("case_id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_return_cases_code_key" ON "supplier_return_cases"("code");

-- CreateIndex
CREATE INDEX "idx_supplier_return_supplier_status" ON "supplier_return_cases"("supplier_id", "status");

-- CreateIndex
CREATE INDEX "idx_supplier_return_evidence" ON "supplier_return_evidence"("case_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_return_items_case_id_faulty_product_id_key" ON "supplier_return_items"("case_id", "faulty_product_id");

-- CreateIndex
CREATE INDEX "idx_supplier_settlement_item_type" ON "supplier_return_settlements"("supplier_return_item_id", "type");

-- CreateIndex
CREATE UNIQUE INDEX "procurement_requests_import_receipt_id_key" ON "procurement_requests"("import_receipt_id");

-- CreateIndex
CREATE INDEX "idx_procurement_requests_warehouse_status" ON "procurement_requests"("warehouse_id", "status");

-- CreateIndex
CREATE INDEX "idx_procurement_requests_status_date" ON "procurement_requests"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "procurement_request_items_request_id_product_id_key" ON "procurement_request_items"("request_id", "product_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_code_key" ON "purchase_orders"("code");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_procurement_request_id_key" ON "purchase_orders"("procurement_request_id");

-- CreateIndex
CREATE INDEX "idx_purchase_orders_supplier_status" ON "purchase_orders"("supplier_id", "status");

-- CreateIndex
CREATE INDEX "idx_purchase_orders_warehouse_status" ON "purchase_orders"("warehouse_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_order_items_purchase_order_id_product_id_key" ON "purchase_order_items"("purchase_order_id", "product_id");

-- CreateIndex
CREATE INDEX "idx_stocktakings_warehouse" ON "stocktakings"("warehouse_id");

-- CreateIndex
CREATE UNIQUE INDEX "stocktaking_items_stocktaking_id_product_id_key" ON "stocktaking_items"("stocktaking_id", "product_id");

-- CreateIndex
CREATE INDEX "idx_audit_user_module_date" ON "audit_logs"("user_id", "module", "created_at");

-- CreateIndex
CREATE INDEX "idx_notifications_user_read" ON "notifications"("user_id", "is_read");

-- CreateIndex
CREATE UNIQUE INDEX "media_assets_public_path_key" ON "media_assets"("public_path");

-- CreateIndex
CREATE INDEX "idx_media_assets_type" ON "media_assets"("media_type");

-- CreateIndex
CREATE INDEX "idx_client_banners_page_status_sort" ON "client_banners"("page_key", "status", "sort_order");

-- CreateIndex
CREATE INDEX "idx_client_banners_deleted" ON "client_banners"("deleted_at");

-- CreateIndex
CREATE INDEX "idx_client_videos_section_status_sort" ON "client_videos"("section_key", "status", "sort_order");

-- CreateIndex
CREATE INDEX "idx_client_videos_page_status_sort" ON "client_videos"("page_key", "status", "sort_order");

-- CreateIndex
CREATE INDEX "idx_client_videos_deleted" ON "client_videos"("deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "pages_key_key" ON "pages"("key");

-- CreateIndex
CREATE UNIQUE INDEX "pages_slug_key" ON "pages"("slug");

-- CreateIndex
CREATE INDEX "idx_pages_status" ON "pages"("status");

-- CreateIndex
CREATE INDEX "idx_page_sections_page_sort" ON "page_sections"("page_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "page_sections_page_id_section_key_key" ON "page_sections"("page_id", "section_key");

-- CreateIndex
CREATE INDEX "idx_section_items_section_sort" ON "section_items"("section_id", "sort_order");

-- CreateIndex
CREATE INDEX "idx_section_media_role_sort" ON "section_media"("section_id", "role", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "articles_slug_key" ON "articles"("slug");

-- CreateIndex
CREATE INDEX "idx_articles_status_published" ON "articles"("status", "published_at");

-- CreateIndex
CREATE UNIQUE INDEX "chat_sessions_public_id_key" ON "chat_sessions"("public_id");

-- CreateIndex
CREATE INDEX "idx_chat_sessions_customer_date" ON "chat_sessions"("customer_id", "created_at");

-- CreateIndex
CREATE INDEX "idx_chat_sessions_status_updated" ON "chat_sessions"("status", "updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "chat_messages_public_id_key" ON "chat_messages"("public_id");

-- CreateIndex
CREATE INDEX "idx_chat_messages_session_date" ON "chat_messages"("session_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "knowledge_articles_slug_key" ON "knowledge_articles"("slug");

-- CreateIndex
CREATE INDEX "idx_knowledge_articles_category_status" ON "knowledge_articles"("category", "status");

-- CreateIndex
CREATE INDEX "idx_knowledge_articles_reindex" ON "knowledge_articles"("reindex_needed", "updated_at");

-- CreateIndex
CREATE INDEX "idx_knowledge_chunks_article" ON "knowledge_chunks"("article_id");

-- CreateIndex
CREATE UNIQUE INDEX "uq_knowledge_chunks_article_index" ON "knowledge_chunks"("article_id", "chunk_index");

-- CreateIndex
CREATE UNIQUE INDEX "parts_sku_key" ON "parts"("sku");

-- CreateIndex
CREATE INDEX "idx_password_reset_codes_user_expires" ON "password_reset_codes"("user_id", "expires_at");

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branches" ADD CONSTRAINT "branches_manager_id_fkey" FOREIGN KEY ("manager_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_permissions" ADD CONSTRAINT "user_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_permissions" ADD CONSTRAINT "user_permissions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "oauth_accounts" ADD CONSTRAINT "oauth_accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profiles" ADD CONSTRAINT "profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_images" ADD CONSTRAINT "product_images_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch_images" ADD CONSTRAINT "branch_images_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouses" ADD CONSTRAINT "warehouses_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventories" ADD CONSTRAINT "inventories_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventories" ADD CONSTRAINT "inventories_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_faulty_product_id_fkey" FOREIGN KEY ("faulty_product_id") REFERENCES "faulty_products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_import_receipt_id_fkey" FOREIGN KEY ("import_receipt_id") REFERENCES "import_receipts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_online_order_id_fkey" FOREIGN KEY ("online_order_id") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_pos_order_id_fkey" FOREIGN KEY ("pos_order_id") REFERENCES "pos_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_stocktaking_id_fkey" FOREIGN KEY ("stocktaking_id") REFERENCES "stocktakings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_transfer_request_id_fkey" FOREIGN KEY ("transfer_request_id") REFERENCES "transfer_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_transactions" ADD CONSTRAINT "inventory_transactions_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_shortage_requests" ADD CONSTRAINT "stock_shortage_requests_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_shortage_requests" ADD CONSTRAINT "stock_shortage_requests_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_shortage_items" ADD CONSTRAINT "stock_shortage_items_shortage_request_id_fkey" FOREIGN KEY ("shortage_request_id") REFERENCES "stock_shortage_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_shortage_items" ADD CONSTRAINT "stock_shortage_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_shortage_histories" ADD CONSTRAINT "stock_shortage_histories_shortage_request_id_fkey" FOREIGN KEY ("shortage_request_id") REFERENCES "stock_shortage_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_alerts" ADD CONSTRAINT "inventory_alerts_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_alerts" ADD CONSTRAINT "inventory_alerts_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_alerts" ADD CONSTRAINT "inventory_alerts_shortage_request_id_fkey" FOREIGN KEY ("shortage_request_id") REFERENCES "stock_shortage_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_receipts" ADD CONSTRAINT "import_receipts_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_receipts" ADD CONSTRAINT "import_receipts_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_receipts" ADD CONSTRAINT "import_receipts_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_receipts" ADD CONSTRAINT "import_receipts_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_receipt_evidence" ADD CONSTRAINT "import_receipt_evidence_receipt_id_fkey" FOREIGN KEY ("receipt_id") REFERENCES "import_receipts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_receipt_items" ADD CONSTRAINT "import_receipt_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_receipt_items" ADD CONSTRAINT "import_receipt_items_receipt_id_fkey" FOREIGN KEY ("receipt_id") REFERENCES "import_receipts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_serials" ADD CONSTRAINT "product_serials_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_serials" ADD CONSTRAINT "product_serials_receipt_item_id_fkey" FOREIGN KEY ("receipt_item_id") REFERENCES "import_receipt_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_serials" ADD CONSTRAINT "product_serials_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "order_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_serials" ADD CONSTRAINT "product_serials_pos_order_item_id_fkey" FOREIGN KEY ("pos_order_item_id") REFERENCES "pos_order_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfer_requests" ADD CONSTRAINT "transfer_requests_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfer_requests" ADD CONSTRAINT "transfer_requests_from_warehouse_id_fkey" FOREIGN KEY ("from_warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfer_requests" ADD CONSTRAINT "transfer_requests_received_by_fkey" FOREIGN KEY ("received_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfer_requests" ADD CONSTRAINT "transfer_requests_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfer_requests" ADD CONSTRAINT "transfer_requests_to_warehouse_id_fkey" FOREIGN KEY ("to_warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfer_discrepancies" ADD CONSTRAINT "transfer_discrepancies_transfer_request_id_fkey" FOREIGN KEY ("transfer_request_id") REFERENCES "transfer_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfer_request_items" ADD CONSTRAINT "transfer_request_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfer_request_items" ADD CONSTRAINT "transfer_request_items_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "transfer_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfer_movements" ADD CONSTRAINT "transfer_movements_transfer_request_id_fkey" FOREIGN KEY ("transfer_request_id") REFERENCES "transfer_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfer_movement_items" ADD CONSTRAINT "transfer_movement_items_movement_id_fkey" FOREIGN KEY ("movement_id") REFERENCES "transfer_movements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transfer_movement_items" ADD CONSTRAINT "transfer_movement_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch_staffs" ADD CONSTRAINT "branch_staffs_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "branch_staffs" ADD CONSTRAINT "branch_staffs_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_orders" ADD CONSTRAINT "pos_orders_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_orders" ADD CONSTRAINT "pos_orders_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_orders" ADD CONSTRAINT "pos_orders_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_order_items" ADD CONSTRAINT "pos_order_items_pos_order_id_fkey" FOREIGN KEY ("pos_order_id") REFERENCES "pos_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pos_order_items" ADD CONSTRAINT "pos_order_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "carts" ADD CONSTRAINT "carts_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_cart_id_fkey" FOREIGN KEY ("cart_id") REFERENCES "carts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_assigned_staff_id_fkey" FOREIGN KEY ("assigned_staff_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_allocations" ADD CONSTRAINT "inventory_allocations_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_allocations" ADD CONSTRAINT "inventory_allocations_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_allocations" ADD CONSTRAINT "inventory_allocations_order_item_id_fkey" FOREIGN KEY ("order_item_id") REFERENCES "order_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_pos_order_id_fkey" FOREIGN KEY ("pos_order_id") REFERENCES "pos_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_callback_events" ADD CONSTRAINT "payment_callback_events_attempt_id_fkey" FOREIGN KEY ("attempt_id") REFERENCES "payment_attempts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_status_histories" ADD CONSTRAINT "order_status_histories_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_status_histories" ADD CONSTRAINT "order_status_histories_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "faulty_products" ADD CONSTRAINT "faulty_products_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "faulty_products" ADD CONSTRAINT "faulty_products_reported_by_fkey" FOREIGN KEY ("reported_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "faulty_products" ADD CONSTRAINT "faulty_products_resolved_by_fkey" FOREIGN KEY ("resolved_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "faulty_products" ADD CONSTRAINT "faulty_products_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "faulty_products" ADD CONSTRAINT "faulty_products_after_sales_case_id_fkey" FOREIGN KEY ("after_sales_case_id") REFERENCES "after_sales_cases"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_tickets" ADD CONSTRAINT "customer_tickets_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_tickets" ADD CONSTRAINT "customer_tickets_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_tickets" ADD CONSTRAINT "customer_tickets_assigned_service_id_fkey" FOREIGN KEY ("assigned_service_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_tickets" ADD CONSTRAINT "customer_tickets_assigned_tech_id_fkey" FOREIGN KEY ("assigned_tech_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_tickets" ADD CONSTRAINT "customer_tickets_resolved_by_fkey" FOREIGN KEY ("resolved_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_tickets" ADD CONSTRAINT "customer_tickets_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_tickets" ADD CONSTRAINT "customer_tickets_pos_order_id_fkey" FOREIGN KEY ("pos_order_id") REFERENCES "pos_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_tickets" ADD CONSTRAINT "customer_tickets_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "after_sales_histories" ADD CONSTRAINT "after_sales_histories_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "after_sales_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "after_sales_refunds" ADD CONSTRAINT "after_sales_refunds_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "after_sales_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "after_sales_evidence" ADD CONSTRAINT "after_sales_evidence_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "after_sales_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "replacement_order_links" ADD CONSTRAINT "replacement_order_links_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "after_sales_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_return_evidence" ADD CONSTRAINT "supplier_return_evidence_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "supplier_return_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_return_items" ADD CONSTRAINT "supplier_return_items_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "supplier_return_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_return_settlements" ADD CONSTRAINT "supplier_return_settlements_supplier_return_item_id_fkey" FOREIGN KEY ("supplier_return_item_id") REFERENCES "supplier_return_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_return_histories" ADD CONSTRAINT "supplier_return_histories_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "supplier_return_cases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "procurement_requests" ADD CONSTRAINT "procurement_requests_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "procurement_requests" ADD CONSTRAINT "procurement_requests_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "procurement_requests" ADD CONSTRAINT "procurement_requests_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "procurement_requests" ADD CONSTRAINT "procurement_requests_supervisor_approved_by_fkey" FOREIGN KEY ("supervisor_approved_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "procurement_requests" ADD CONSTRAINT "procurement_requests_ops_reviewed_by_fkey" FOREIGN KEY ("ops_reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "procurement_requests" ADD CONSTRAINT "procurement_requests_bod_approved_by_fkey" FOREIGN KEY ("bod_approved_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "procurement_requests" ADD CONSTRAINT "procurement_requests_import_receipt_id_fkey" FOREIGN KEY ("import_receipt_id") REFERENCES "import_receipts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "procurement_request_items" ADD CONSTRAINT "procurement_request_items_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "procurement_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "procurement_request_items" ADD CONSTRAINT "procurement_request_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_procurement_request_id_fkey" FOREIGN KEY ("procurement_request_id") REFERENCES "procurement_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_items" ADD CONSTRAINT "purchase_order_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stocktakings" ADD CONSTRAINT "stocktakings_confirmed_by_fkey" FOREIGN KEY ("confirmed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stocktakings" ADD CONSTRAINT "stocktakings_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stocktakings" ADD CONSTRAINT "stocktakings_warehouse_id_fkey" FOREIGN KEY ("warehouse_id") REFERENCES "warehouses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stocktaking_items" ADD CONSTRAINT "stocktaking_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stocktaking_items" ADD CONSTRAINT "stocktaking_items_stocktaking_id_fkey" FOREIGN KEY ("stocktaking_id") REFERENCES "stocktakings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "page_sections" ADD CONSTRAINT "page_sections_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "pages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section_items" ADD CONSTRAINT "section_items_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "page_sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "section_media" ADD CONSTRAINT "section_media_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "page_sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_sessions" ADD CONSTRAINT "chat_sessions_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "chat_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "knowledge_chunks" ADD CONSTRAINT "knowledge_chunks_article_id_fkey" FOREIGN KEY ("article_id") REFERENCES "knowledge_articles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaigns" ADD CONSTRAINT "campaigns_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leads" ADD CONSTRAINT "leads_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "campaigns"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diagnostic_results" ADD CONSTRAINT "diagnostic_results_faulty_product_id_fkey" FOREIGN KEY ("faulty_product_id") REFERENCES "faulty_products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diagnostic_results" ADD CONSTRAINT "diagnostic_results_technician_id_fkey" FOREIGN KEY ("technician_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "password_reset_codes" ADD CONSTRAINT "password_reset_codes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
