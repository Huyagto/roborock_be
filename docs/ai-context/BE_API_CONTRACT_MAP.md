# Backend API Contract Map

## Response envelope
- Success responses usually follow:
  - `{ success: true, message, data }`
- Error responses usually follow:
  - `{ success: false, error: { code, message, details? } }`
- Exception:
  - `/api/auth/events` is SSE.
  - `/api/workbench/pos-orders/:id/invoice-export` returns file content.

## Auth
Base path: `/api/auth`

| Method | Path | Handler | Request | Response shape | Auth |
|---|---|---|---|---|---|
| POST | `/register` | `Auth.controller.register` | body: `fullName,email,phone,password` | created user payload in success envelope | public |
| POST | `/login` | `login` | body: `email,password` | tokens + user/session data | public |
| POST | `/login/customer` | `loginCustomer` | body: `email,password` | tokens + customer session | public |
| POST | `/login/staff` | `loginStaff` | body: `email,password` | tokens + staff session | public |
| POST | `/login/admin` | `loginAdmin` | body: `email,password` | tokens + admin session | public |
| POST | `/refresh` | `refresh` | body optional: `refreshToken` or refresh cookie | new tokens | public/token-based |
| POST | `/logout` | `logout` | body optional: `refreshToken` or refresh cookie | success/no data | public/token-based |
| POST | `/logout-all` | `logoutAll` | none | success/no data | bearer auth |
| GET | `/me` | `me` | none | current user object | bearer auth |
| GET | `/permissions` | `permissions` | none | `{ permissions, role }` | bearer auth |
| GET | `/events` | `events` | none | SSE stream | bearer auth |
| PATCH | `/change-password` | `changePassword` | body: `oldPassword,newPassword` | success/no data | bearer auth |
| POST | `/google` | `googleLogin` | body: `token` | tokens + user/session data | public |
| POST | `/forgot-password` | `forgotPassword` | body: `email` | generic success message | public |
| POST | `/reset-password` | `resetPassword` | body: `email,code,newPassword` | success/no data | public |

## Content Management
Base path: `/api/content-management`

### Categories
- `GET /categories`: query `page,limit,search,status,parentId,sortBy,sortOrder`, permission `category.read`
- `GET /categories/slug/:slug`: permission `category.read`
- `GET /categories/:id`: permission `category.read`
- `POST /categories`: multipart/body category fields, permission `category.create`
- `PATCH /categories/:id`: multipart/body partial category fields, permission `category.update`
- `DELETE /categories/:id`: permission `category.delete`

### Products
- `GET /products`: query `page,limit,search,status,categoryId,isFeatured,includeDeleted,sortBy,sortOrder`, permission `product.read`
- `GET /products/:id`: permission `product.read`
- `POST /products`: body `name,slug,sku?,brand?,badge?,shortDescription?,description?,features?,specifications?,priceOnline,pricePos?,categoryId,warrantyMonths?,metaTitle?,metaDescription?,status,displayStatus,isFeatured,sortOrder`, permission `product.create`
- `PATCH /products/:id`: partial body, permission `product.update`
- `DELETE /products/:id`: permission `product.delete`
- `PATCH /products/:id/restore`: permission `product.update`

### Product images and variants
- `GET /products/:productId/images`: permission `product_image.read`
- `POST /products/:productId/images`: multipart/body `image` + `alt?,sortOrder?,isPrimary?`, permission `product_image.create`
- `PATCH /product-images/:imageId`: body `alt?,sortOrder?,isPrimary?`, permission `product_image.update`
- `DELETE /product-images/:imageId`: permission `product_image.delete`
- `PATCH /product-images/:imageId/set-primary`: permission `product_image.update`
- `GET /products/:productId/variants`: permission `product.read`
- `POST /products/:productId/variants`: body variant fields, permission `product.update`
- `PATCH /product-variants/:variantId`: partial variant body, permission `product.update`
- `DELETE /product-variants/:variantId`: permission `product.update`

### Banners
- `GET /banners`: query `page,limit,search,status,pageKey`, permission `banner.read`
- `GET /banners/:id`: permission `banner.read`
- `POST /banners`: multipart/body banner fields + image files, permission `banner.create`
- `PATCH /banners/:id`: multipart/body partial banner fields, permission `banner.update`
- `DELETE /banners/:id`: permission `banner.delete`

### Videos
- `GET /videos`: query `page,limit,search,status,pageKey,sectionKey`, permission `video.read`
- `GET /videos/:id`: permission `video.read`
- `POST /videos`: multipart/body `pageKey?,sectionKey,title?,description?,videoUrl?,posterUrl?,autoplay,muted,loop,sortOrder,status`, permission `video.create`
- `PATCH /videos/:id`: partial multipart/body, permission `video.update`
- `DELETE /videos/:id`: permission `video.delete`

### Page sections
- `GET /page-sections`: query `page,status`, permission `page_section.read`
- `GET /page-sections/:key`: permission `page_section.read`
- `PATCH /page-sections/:key`: body partial section content fields, permission `page_section.update`

## Client
Base path: `/api/client`

| Method | Path | Request | Response shape | Auth |
|---|---|---|---|---|
| GET | `/categories` | query `page,limit,search,parentId` | category list | public |
| GET | `/categories/:slug` | path slug | category detail | public |
| GET | `/branches` | query may include `items,address,latitude,longitude` | branch list with recommendation ordering | public |
| GET | `/products` | query `page,limit,search,categoryId,categorySlug,isFeatured,view,sortBy,sortOrder` | product list | public |
| GET | `/products/:slug` | path slug | product detail | public |
| GET | `/banners` | query `page` | banner list | public |
| GET | `/videos` | query `pageKey,sectionKey` | video list | public |
| GET | `/page-sections` | query `page,pageKey` | section list | public |
| GET | `/page-sections/:key` | path key | section detail | public |
| GET | `/notifications` | none | current user notifications | bearer auth |
| PATCH | `/notifications/:id/read` | path id | updated notification | bearer auth |
| GET | `/tickets` | query `limit` | current customer tickets | bearer auth |
| POST | `/tickets` | body `branchId?,orderId?,productId?,type,subject,message` | created ticket | bearer auth |
| POST | `/orders` | body `paymentMethod=COD, shipping{...}, note?, items[]` | created online order | bearer auth |
| GET | `/orders` | query `page?,limit?,status?,search?,dateFrom?,dateTo?` | current customer orders as `{ items, total }` in success envelope | bearer auth |
| GET | `/orders/me` | same query and response as `/orders`; explicit self-service alias | current customer orders | bearer auth |
| GET | `/orders/:id` | path id | current customer order detail | bearer auth |

## Access Management
Base path: `/api/access-management`

### Roles and permissions
- `GET /roles`: permissions any of `role.read` or `user.update`
- `GET /roles/:id`: `role.read`
- `POST /roles`: body `name`, permission `role.create`
- `PATCH /roles/:id`: body partial `name`, permission `role.update`
- `PUT /roles/:id/permissions`: body `permissions[]`, permission `permission.assign`
- `GET /permissions`: `role.read`
- `GET /permissions/tree`: `role.read`

### Branches
- `GET /branches`: `branch.read`
- `GET /branches/:id`: `branch.read`
- `POST /branches`: branch body, `branch.create`
- `PATCH /branches/:id`: partial branch body, `branch.update`

### Users
- `GET /users`: query `search,status,roleName,scope`, `user.read`
- `POST /users`: body `fullName,email,password,roleId,status,branchIds[]`, `user.create`
- `PATCH /users/:id`: body `fullName?,email?,status?,password?`, `user.update`
- `PATCH /users/:id/role`: body `roleId`, `user.update`
- `PUT /users/:id/branches`: body `branchIds[]`, `user.update`

### Logs
- `GET /audit-logs`: query `page,limit,search,module,action,userId`, `audit_log.read`
- `GET /activity-logs`: same query, `audit_log.read`
- `GET /staff-change-history`: same query, `audit_log.read`
- `GET /login-logs`: query `page,limit,search,status,userId`, `audit_log.read`
- `GET /error-logs`: query `page,limit`, `audit_log.read`

## Cart
Base path: `/api/cart`

- `GET /`: current cart, bearer auth + `CUSTOMER`
- `POST /items`: body `productId,quantity`, bearer auth + `CUSTOMER`
- `PATCH /items`: body `productId,quantity`, bearer auth + `CUSTOMER`
- `DELETE /items/:productId`: remove item, bearer auth + `CUSTOMER`
- `DELETE /`: clear cart, bearer auth + `CUSTOMER`

## Profiles
Base path: `/api/profiles`

- `GET /`: customer profiles
- `GET /:id`: profile detail
- `POST /`: body `phone?,address?,isDefault?`
- `PUT /:id`: same partial shape
- `DELETE /:id`
- `PATCH /:id/set-default`
- Auth: bearer auth + `CUSTOMER`

## Workbench
Base path: `/api/workbench`

### Overview and reference data
- `GET /overview`
- `GET /branches`
- `GET /notifications`
- `PATCH /notifications/:id/read`
- `GET /warehouses`

### Inventory
- `GET /inventory`: query `warehouseId?,search?`
- `GET /inventory-history`: query `warehouseId?,search?,type?`
- `GET /inventory-alerts/low-stock`: query `threshold?,warehouseId?`

### Transfers, receipts, stocktaking, faulty
- `GET /transfers`
- `POST /transfers`: body `fromWarehouseId,toWarehouseId,note?,items[]`
- `PATCH /transfers/:id/status`: body `status`
- `GET /import-receipts`
  - Read-only legacy receipt history. There is no direct-create endpoint; use purchase-order goods receipts.
- `GET /stocktakings`
- `POST /stocktakings`: body `warehouseId,note?,items[]`
- `PATCH /stocktakings/:id/status`: body `status,note?,items?`
- `GET /faulty-products`
- `POST /faulty-products`: body `warehouseId,productId,quantity,reason`
- `PATCH /faulty-products/:id/status`: body `status`
- `POST /faulty-products/escalations`: body `faultyProductId,note?`

### POS
- `GET /pos-orders`
- `POST /pos-sales`: body `branchId,paymentMethod,note?,discountCode?,discountType?,discountValue?,markAsPaid?,items[]`; nhân viên phụ trách được lấy từ người dùng đã xác thực
- `PATCH /pos-orders/:id/status`: body `status`
- `POST /pos-orders/:id/cancel`: body `reason?`
- `GET /pos-orders/:id/invoice`
- `GET /pos-orders/:id/invoice-export`: query `format=html|pdf|txt`

### Warehouse pick and online orders
- `GET /warehouse-pick-requests`
- `PATCH /warehouse-pick-requests/:type/:id/complete`
- `GET /online-orders`
- `PATCH /online-orders/:id/status`: body `status`
- `PATCH /online-orders/:id/details`: body partial customer/shipping fields

### Customers and tickets
- `GET /customers`
- `POST /customers`: body `fullName,email,phone?,address?,status?`
- `PATCH /customers/:id`: partial body
- `GET /customers/:id/history`
- `GET /customer-tickets`
- `POST /customer-tickets`: body `customerId?,branchId?,orderId?,posOrderId?,productId?,type,subject?/reason?,message?/reason?/note?`
- `PATCH /customer-tickets/:id/status`: body `status,resolution?`

### Procurement and reporting
- `GET /procurement-requests`
- `POST /procurement-requests`: body `warehouseId,supplierId?,note?,items[]`
- `PATCH /procurement-requests/:id/status`: body `status,items?`
- `GET /stocktaking-discrepancies`
- `POST /stocktakings/:id/discrepancy-report`: body `severity,note`
- `PATCH /stocktakings/:id/discrepancy-review`: body `decision,note`
- `GET /reports/staff-sales`
- `GET /reports/branch-performance`
- `GET /reports/slow-moving-inventory`
- `GET /reports/faulty-products`
- `GET /approval-history/procurement`
- `GET /approval-history/faulty-products`
- `GET /bod-summary`
- `POST /branch-reports/send`: body `note?`

### Workbench auth model
- All endpoints require bearer auth.
- Authorization is permission-based with mixed `requirePermission` and `requireAnyPermission`.
- Exact permission names are in `BE_RBAC_PERMISSION_MAP.md`.

## BOD
Base path: `/api/bod`

- `GET /partners`
- `GET /campaigns`
- `GET /leads`
- `GET /contracts`
- `GET /performance`
- Response: standard success envelope with list/summary data
- Auth: bearer auth + any-of related business permissions

## Tech
Base path: `/api/tech`

- `GET /diagnostics`
- `POST /diagnostics`
- `POST /escalations`
- `GET /parts`
- `GET /diagnostics/:id/evidence`
- `POST /diagnostics/:id/evidence`
- `DELETE /diagnostics/:id/evidence/:assetId`
- Response: standard success envelope
- Auth: bearer auth + repair/media permissions

## Payment
Base path: `/api/payment`

- `POST /zalopay/create`: bearer auth, body `orderId,amount,description?`, returns `data.orderUrl`
- `POST /zalopay/callback`: provider callback body
- `POST /vnpay/create`: bearer auth, body `orderId,amount,description?`, returns `data.paymentUrl`
- `GET /vnpay/ipn`: provider IPN query
- `GET /vnpay/return`: provider return query

## Endpoint usage notes
- Client/public endpoints likely consumed by a separate frontend repo: `frontend verification needed`
- Canonical ownership is singular: access management owns staff users, content management owns product administration, and client owns storefront product reads.
# Workflow APIs added (2026-07-12)

- `POST /payment/*` creates a durable payment attempt; provider callbacks are idempotent. `POST /payment/reconcile` expires/reconciles pending sandbox attempts.
- `/stock-replenishment/shortages` manages shortage requests, source suggestions, inter-branch routing, and escalation to procurement.
- `/purchase-orders` manages supplier confirmation. Goods receipts use `DRAFT -> COUNTED -> QC_PENDING -> POSTED`; only `POSTED` changes inventory. `Idempotency-Key` uniquely identifies a receipt.
- `/after-sales/cases` manages return, exchange, warranty, evidence, sandbox refund, and a single linked replacement order.
- `/supplier-returns` manages faulty-goods return from warehouse through Ops/BOD approval, RMA, shipment, supplier receipt, and settlement.
- Goods receipts and supplier returns expose URL-based evidence endpoints. Transfer discrepancy status creates a durable discrepancy record with an item snapshot.
- New workflow endpoints use granular permissions (`stock_shortage.*`, `purchase_order.*`, `goods_receipt.*`, `after_sales.*`, `supplier_return.*`) instead of the generic approval permission.
# Deep workflow additions (2026-07-12)

- `GET /workbench/inventory-allocations`: list scoped allocation proposals.
- `POST /workbench/inventory-allocations/:id/action`: Warehouse confirms or cancels a proposal.
- `POST /workbench/transfers/:id/discrepancies/:discrepancyId/resolve`: Operations resolves missing stock with `WRITE_OFF_LOSS`, `RECEIVE_FOUND`, or `RETURN_TO_SOURCE` and item quantities.
- Purchase-order receipt creation accepts supplier invoice metadata, shipping/other costs, lot number and serial numbers.
- Payment reconciliation also runs through `PAYMENT_RECONCILIATION_CRON` when `PAYMENT_RECONCILIATION_ENABLED` is enabled.
- `GET /payment/reconciliation-runs`: returns persisted manual/scheduled reconciliation summaries.
- `GET /workbench/transfers` includes immutable `movements` with per-product receipt/dispatch quantities.

# Closed-loop API rules (2026-07-13)

- Completing online/POS picking assigns physical serials and consumes the confirmed allocation in the same transaction.
- Cancelling an approved, not-yet-dispatched transfer releases source reservation. Shipping transfers can no longer be cancelled after physical dispatch.
- Transfer discrepancy resolution rejects partial, duplicate or excess coverage.
- After-sales creation validates completed-sale eligibility, remaining claim quantity, warranty period and exact serial ownership.
- After-sales receive posts faulty stock; repair completion releases it. Refund amount is capped by both the paid amount and the case-item value.
- Supplier return `settle` accepts one or more typed settlement rows without exceeding each return item. `receive-replacement` accepts unique settlement receipts and requires `supplier_return.receive_replacement`.
- After-sales creation accepts `componentType`, original-box/seal declarations and unauthorized-repair disclosure. Main-device warranty/exchange requires a serial; exchange expires after 15 days.
- `GET /after-sales/my-warranty-items` returns one customer-owned physical item per quantity/serial from delivered online orders and completed POS orders, including component coverage and linked after-sales cases.
- Reject actions require `rejectionReasonCode`. Exceptional return approval is exposed only through `after_sales.exception_approve` and remains BOD-only in the backend workflow.
- Supplier settlement accepts a `referenceCode`; replacement receipt identifies the exact immutable `settlementId` rather than a product aggregate.
