# Backend Database Map

## Source of truth
- Main schema: `prisma/schema.prisma`
- Migrations: `prisma/migrations/*`
- Seed: `prisma/seed.js`

## Core auth/RBAC models
- `Role`
  - one-to-many with `User`
  - many-to-many to `Permission` through `RolePermission`
- `Permission`
  - catalog of permission keys
  - many-to-many with `Role` through `RolePermission`
  - many-to-many with `User` through `UserPermission`
- `RolePermission`
- `UserPermission`
- `User`
  - belongs to `Role`
  - has refresh tokens, OAuth accounts, password reset codes, profiles, carts, orders, notifications, branch staff assignments
- `OAuthAccount`
- `RefreshToken`
- `PasswordResetCode`
- `Profile`

## Product/content models
- `Category`
  - self-reference parent/children
  - one-to-many with `Product`
- `Product`
  - belongs to `Category`
  - has `ProductImage`, `ProductVariant`
  - referenced by cart items, order items, inventory, faulty products, stocktaking, procurement, transfer items
- `ProductImage`
- `ProductVariant`
- `ClientBanner`
- `ClientVideo`
- `Page`
- `PageSection`
- `SectionItem`
- `SectionMedia`
- `Article`
- `MediaAsset`

## Branch/store/warehouse models
- `Branch`
  - has staff assignments, warehouses, orders, POS orders, shifts, images, tickets
- `BranchStaff`
  - join table between users and branches
- `BranchImage`
- `Warehouse`
  - belongs to branch
  - has inventories, import receipts, faulty products, stocktakings, transfers
- `Supplier`

## Inventory/operations models
- `Inventory`
  - unique by `(warehouseId, productId)`
- `InventoryTransaction`
  - links warehouse/product and operational events
- `ImportReceipt`
- `ImportReceiptItem`
- `TransferRequest`
- `TransferRequestItem`
- `Stocktaking`
- `StocktakingItem`
- `FaultyProduct`

## Order/payment/cart models
- `Cart`
- `CartItem`
- `Order`
  - online order
  - belongs to customer user and branch
  - has items, payments, status histories
- `OrderItem`
- `OrderPayment`
- `OrderStatusHistory`
- `PosOrder`
- `PosOrderItem`
- `Shift`
- `ShiftStaff`

## Customer service / tech models
- `CustomerTicket`
- `Appointment`
- `DiagnosticResult`
- `Part`
- likely evidence/media references connect through `MediaAsset` or related metadata in tech controller logic

## HR / business models
- `Attendance`
- `Payroll`
- `Candidate`
- `Partner`
- `Campaign`
- `Lead`
- `Contract`

## Important relationships for requested domains
### product
- `Category 1 -> many Product`
- `Product 1 -> many ProductImage`
- `Product 1 -> many ProductVariant`
- `Product 1 -> many Inventory`
- `Product 1 -> many OrderItem`
- `Product 1 -> many CartItem`

### order
- `User(customer) 1 -> many Order`
- `Branch 1 -> many Order`
- `Order 1 -> many OrderItem`
- `Order 1 -> many OrderPayment`
- `Order 1 -> many OrderStatusHistory`
- `User(staff) 1 -> many assigned Order` via `OrderAssignedStaff`

### cart
- `User(customer) 1 -> many Cart`
- `Cart 1 -> many CartItem`
- `CartItem -> Product`

### role / permission
- `Role 1 -> many User`
- `Role many <-> many Permission`
- `User many <-> many Permission`

### inventory
- `Warehouse 1 -> many Inventory`
- `Warehouse 1 -> many InventoryTransaction`
- `Inventory -> Product`
- `TransferRequest` links source and destination warehouses
- `ImportReceipt` increments inventory
- `Stocktaking` adjusts/validates inventory
- `FaultyProduct` tracks quarantined/problem stock

## Migration highlights by folder names
- `20260626043834_init`: baseline schema
- `20260628090000_auth_refresh_tokens`: refresh token persistence
- `20260628143000_role_permissions`: RBAC join tables
- `20260628152000_permission_module_catalog`: permission catalog metadata
- `20260628161000_media_assets_catalog`: media asset catalog
- `20260630090000_business_workflow_domains`: broader workflow/business domain tables
- `20260701130000_password_reset_codes` and `20260701140854_add_password_reset_codes`
- `20260702190000_online_order_shipping_workflow`
- `20260705093000_add_order_code`

## Seed data notes
- `prisma/seed.js` seeds:
  - standard roles
  - permission catalog
  - role-permission mappings
  - demo users
  - categories/products/images/variants
  - pages/sections/banners/videos
  - demo online orders
  - suppliers, import receipt, transfer, inventory
- Seed also reveals intended permission naming conventions.

## Database access pattern
- Prisma client is created in `src/config/prisma.js` using `@prisma/adapter-pg`.
- Connection string comes from `DATABASE_URL`.

## FE dependency note
- Which frontend screens use which tables is not fully inferable here: `frontend verification needed`
