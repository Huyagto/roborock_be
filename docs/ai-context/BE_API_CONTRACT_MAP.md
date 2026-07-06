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

## Users
Base path: `/api/users`

| Method | Path | Handler | Request | Response shape | Auth |
|---|---|---|---|---|---|
| GET | `/` | `users.getAll` | query: `page,limit,roleId,status,search` | paginated/list staff data | bearer + hard role |
| GET | `/:id` | `users.getById` | path: `id` | single user | bearer + hard role |
| POST | `/` | `users.create` | body: `fullName,email,password,roleName` | created user | bearer + `SYSTEM_ADMIN` |
| PUT | `/:id` | `users.update` | body: `fullName?,status?,roleName?` | updated user | bearer + `SYSTEM_ADMIN` |
| PATCH | `/:id/reset-password` | `users.resetPassword` | body: `newPassword` | success | bearer + `SYSTEM_ADMIN` |
| PATCH | `/:id/status` | `users.toggleStatus` | body: `status` | updated status | bearer + hard role |
| DELETE | `/:id` | `users.remove` | path: `id` | success/soft delete | bearer + `SYSTEM_ADMIN` |

## Products
Base path: `/api/products`

| Method | Path | Handler | Request | Response shape | Auth |
|---|---|---|---|---|---|
| GET | `/` | `products.getAll` | query: `page,limit,search,categoryId,categorySlug,status,includeDeleted,sortBy,sortOrder` | product list | public |
| GET | `/featured` | `products.getFeatured` | query: `limit` | featured product list | public |
| GET | `/slug/:slug` | `products.getBySlug` | path: `slug` | product detail | public |
| GET | `/:id` | `products.getById` | path: `id` | product detail | public |
| POST | `/` | `products.create` | multipart/body: product fields + `thumbnail` + `images` + optional `variants` | created product | bearer + product-manager hard role |
| PUT | `/:id` | `products.update` | multipart/body partial product fields | updated product | bearer + product-manager hard role |
| DELETE | `/:id` | `products.remove` | path: `id` | success/soft delete | bearer + product-manager hard role |
| POST | `/:id/images` | `products.addImages` | multipart/body with `images[]` metadata + files | created images | bearer + product-manager hard role |
| PATCH | `/:id/images/reorder` | `products.reorderImages` | body: `images[{id,sortOrder}]` | reordered images | bearer + product-manager hard role |
| DELETE | `/:id/images/:imageId` | `products.deleteImage` | path: `id,imageId` | success | bearer + product-manager hard role |
| POST | `/:id/variants` | `products.createVariant` | body: variant fields | created variant | bearer + product-manager hard role |
| PUT | `/:id/variants/:variantId` | `products.updateVariant` | body: partial variant fields | updated variant | bearer + product-manager hard role |
| DELETE | `/:id/variants/:variantId` | `products.deleteVariant` | path params | success | bearer + product-manager hard role |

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
| GET | `/orders/:id` | path id | current customer order detail | bearer auth |

## Access Management
Base path: `/api/access-management`

### Roles and permissions
- `GET /roles`: permissions any of `role.read` or `user.update`
- `GET /roles/:id`: `role.read`
- `POST /roles`: body `name`, currently guarded by `role.update`
- `PATCH /roles/:id`: body partial `name`, currently guarded by `role.update`
- `PUT /roles/:id/permissions`: body `permissions[]`, permission `permission.assign`
- `GET /permissions`: `role.read`
- `GET /permissions/tree`: `role.read`

### Branches
- `GET /branches`: `branch.read`
- `POST /branches`: branch body, `branch.create`
- `PATCH /branches/:id`: partial branch body, `branch.update`

### Users
- `GET /users`: query `search,status,roleName,scope`, `user.read`
- `POST /users`: body `fullName,email,password,roleId,status,branchIds[]`, `user.update`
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
- `POST /import-receipts`: body `warehouseId,supplierId,note?,items[]`
- `GET /stocktakings`
- `POST /stocktakings`: body `warehouseId,note?,items[]`
- `PATCH /stocktakings/:id/status`: body `status,note?,items?`
- `GET /faulty-products`
- `POST /faulty-products`: body `warehouseId,productId,quantity,reason`
- `PATCH /faulty-products/:id/status`: body `status`
- `POST /faulty-products/escalations`: body `faultyProductId,note?`

### Shift and POS
- `GET /shifts`
- `POST /shifts/open`: body `branchId,name`
- `PATCH /shifts/:id`: body `branchId?,name?,status?`
- `PATCH /shifts/:id/close`
- `POST /shifts/:id/staffs`: body `staffId`
- `GET /pos-orders`
- `POST /pos-sales`: body `branchId,shiftId,paymentMethod,note?,discountCode?,discountType?,discountValue?,markAsPaid?,items[]`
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

## HR
Base path: `/api/hr`

- `GET /attendance`, `POST /attendance`, `PATCH /attendance/:id`
- `GET /payroll`, `POST /payroll`, `PATCH /payroll/:id`
- `GET /candidates`, `POST /candidates`, `PATCH /candidates/:id`
- Response: standard success envelope
- Auth: bearer auth + permission-based (`hr.attendance.*`, `hr.payroll.*`, `hr.recruitment.*`)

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

- `GET /appointments`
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
- Some legacy endpoints overlap newer permission-based modules:
  - `users` vs `access-management/users`
  - `products` vs `content-management/products`
