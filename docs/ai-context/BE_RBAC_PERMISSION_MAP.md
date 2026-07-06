# Backend RBAC Permission Map

## Current RBAC model
- Authentication: bearer JWT in `Authorization: Bearer <token>`.
- User context is attached by `src/middleware/auth.middleware.js`.
- Current `req.user` includes:
  - `id`
  - `role`
  - `permissions[]`
- Permissions are merged from:
  - role permissions (`role_permissions`)
  - direct user permissions (`user_permissions`)

## Data model
- Roles: Prisma model `Role`
- Permissions: Prisma model `Permission`
- Role-to-permission: `RolePermission`
- User-to-permission override: `UserPermission`
- User-to-role: `User.roleId`

## Middleware locations
- Auth middleware: `src/middleware/auth.middleware.js`
- Hard role middleware: `src/middleware/role.middleware.js`
- All-required permission middleware: `src/middleware/permission.middleware.js`
- Any-of permission middleware: `src/middleware/permission-any.middleware.js`

## Permission source catalog
- Seed catalog and standard role mapping live in `prisma/seed.js`.
- Permission examples:
  - content: `product.read`, `category.update`, `banner.create`
  - access management: `user.read`, `role.update`, `permission.assign`
  - operations: `branch.read`, `customer.read`, `workflow.approve`
  - inventory: `inventory.read`, `inventory.inbound.create`, `stocktake.create`
  - service/tech: `repair.read`, `repair.diagnose`, `repair.media.create`
  - HR: `hr.attendance.read`, `hr.payroll.update`
  - business: `partner.read`, `marketing.campaign.read`, `contract.read`

## Role model currently visible
From `src/shared/constants/roles.js`:
- `CUSTOMER`
- `POS_STAFF`
- `CUSTOMER_SERVICE_STAFF`
- `WAREHOUSE_STAFF`
- `TECHNICAL_STAFF`
- `STORE_SUPERVISOR`
- `OPERATIONS_MANAGER`
- `PRODUCT_MANAGER`
- `HR_MANAGER`
- `BOD`
- `SYSTEM_ADMIN`

## Modules already using permission-based checks
- `content-management`
- `access-management`
- `workbench`
- `hr`
- `bod`
- `tech`

## Modules still using hard role checks
- `users`
- `products` write actions
- `cart`
- `profiles`

## Endpoint groups with hard role checks
### `users`
- `GET /api/users`
- `GET /api/users/:id`
- `POST /api/users`
- `PUT /api/users/:id`
- `PATCH /api/users/:id/reset-password`
- `PATCH /api/users/:id/status`
- `DELETE /api/users/:id`

### `products`
- `POST /api/products`
- `PUT /api/products/:id`
- `DELETE /api/products/:id`
- `POST /api/products/:id/images`
- `PATCH /api/products/:id/images/reorder`
- `DELETE /api/products/:id/images/:imageId`
- `POST /api/products/:id/variants`
- `PUT /api/products/:id/variants/:variantId`
- `DELETE /api/products/:id/variants/:variantId`

### `cart`
- All endpoints require `CUSTOMER`

### `profiles`
- All endpoints require `CUSTOMER`

## Endpoint groups using `requireAnyPermission`
- Much of `workbench`
- `access-management/roles`
- `bod`

## Endpoint groups using `requirePermission`
- Most of `content-management`
- High-importance write endpoints in `access-management`
- Some stricter workbench routes
- `hr`
- `tech`

## Endpoints that likely need permission-based checks instead of hard role checks
- All write endpoints in `src/modules/users/routes/users.route.js`
- All write endpoints in `src/modules/products/routes/products.route.js`
- Potentially all customer-only resource routes in `cart` and `profiles` if the system wants consistent permission enforcement across customer/staff channels

## RBAC gaps observed
1. Hybrid enforcement model exists.
- Older modules are role-based.
- Newer modules are permission-based.

2. Same domain has overlapping access styles.
- Example: product administration exists in both `products` and `content-management`.

3. Some permission names exist in seed but route usage is inconsistent.
- Example: `user.create` exists, but `access-management POST /users` currently checks `user.update`.
- Example: `role.create` exists, but `access-management POST /roles` currently checks `role.update`.

4. `login-logs` and `error-logs` routes use `audit_log.read`.
- More granular permissions exist in seed (`login_log.read`, `error_log.read`) but route enforcement does not use them.

## Current enforcement rule
- Backend is the source of truth for authz.
- FE-only gating is insufficient.
- If FE hides a button but backend route allows the action, access control is incomplete.

## Recommended rule for future tasks
- Every protected API must check permission at backend level.
- Role checks should be limited to:
  - bootstrap flows
  - compatibility-only routes
  - explicitly documented exceptions
- Prefer permission checks over role-name branching.

## Migration direction
- Keep current contracts unchanged.
- Replace hard role checks gradually with permission checks.
- Map old role guards to permission bundles in route middleware first.
- Preserve `CUSTOMER` special-case behavior only where domain truly depends on customer identity, not just capability.
