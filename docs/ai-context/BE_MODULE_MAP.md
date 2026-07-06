# Backend Module Map

## Global architecture
- Router layer wires middleware and validation.
- Controller layer maps HTTP input/output.
- Service layer holds business logic.
- Repository layer talks to Prisma/database.

## Auth
- Purpose: customer/staff/admin login flows, JWT issuance, refresh/logout, current session, password reset, Google login.
- Routes: `src/modules/Auth/routes/auth.route.js`
- Controller: `src/modules/Auth/controller/auth.controller.js`
- Service: `src/modules/Auth/service/auth.service.js`
- Repository: `src/modules/Auth/repository/auth.repository.js`
- Validation: `src/modules/Auth/validation/auth.validation.js`
- Notes:
  - Uses refresh token persistence in DB.
  - Supports SSE endpoint `/auth/events`.
  - Builds refresh cookie manually in controller.

## users
- Purpose: legacy staff account CRUD for admins/store management roles.
- Routes: `src/modules/users/routes/users.route.js`
- Controller: `src/modules/users/controller/users.controller.js`
- Service: `src/modules/users/service/users.service.js`
- Repository: `src/modules/users/repository/users.repository.js`
- Validation: `src/modules/users/validation/users.validation.js`
- Notes:
  - Protected by `requireRole`, not permission middleware.
  - Overlaps with `access-management/users`.

## products
- Purpose: public product listing/detail + product-manager CRUD for products/images/variants.
- Routes: `src/modules/products/routes/products.route.js`
- Controller: `src/modules/products/controller/products.controller.js`
- Service: `src/modules/products/service/products.service.js`
- Repository: `src/modules/products/repository/products.repository.js`
- Validation: `src/modules/products/validation/products.validation.js`
- Notes:
  - Public GET endpoints.
  - Write endpoints require product management roles.
  - Uses multipart upload for thumbnail/images.

## content-management
- Purpose: permission-based CMS for products, categories, product images, variants, banners, videos, page sections.
- Routes: `src/modules/content-management/routes/content-management.route.js`
- Controller: `src/modules/content-management/controller/content-management.controller.js`
- Service: `src/modules/content-management/service/content-management.service.js`
- Repository: `src/modules/content-management/repository/content-management.repository.js`
- Validation: `src/modules/content-management/validation/content-management.validation.js`
- Notes:
  - This is the more modern permission-based content admin module.
  - Includes audit logging via content audit service logic.

## client
- Purpose: client-facing read APIs and authenticated customer actions.
- Routes: `src/modules/client/routes/client.route.js`
- Controller: `src/modules/client/controller/client.controller.js`
- Service: `src/modules/client/service/client.service.js`
- Validation: `src/modules/client/validation/client.validation.js`
- Notes:
  - Exposes categories, branches, products, banners, videos, page sections.
  - Authenticated customer actions: notifications, tickets, online orders.
  - FE usage mapping is incomplete in this repo: `frontend verification needed`.

## access-management
- Purpose: roles, permissions, branches, backoffice users, role-permission assignment, branch assignment, audit/login/error logs.
- Routes: `src/modules/access-management/routes/access-management.route.js`
- Controller: `src/modules/access-management/controller/access-management.controller.js`
- Service: `src/modules/access-management/service/access-management.service.js`
- Repository: `src/modules/access-management/repository/access-management.repository.js`
- Validation: `src/modules/access-management/validation/access-management.validation.js`
- Notes:
  - Main RBAC admin module.
  - Uses `requirePermission` / `requireAnyPermission`.

## cart
- Purpose: customer shopping cart.
- Routes: `src/modules/cart/routes/cart.route.js`
- Controller: `src/modules/cart/controller/cart.controller.js`
- Service: `src/modules/cart/service/cart.service.js`
- Repository: `src/modules/cart/repository/cart.repository.js`
- Validation: `src/modules/cart/validation/cart.validation.js`
- Notes:
  - All routes locked to `CUSTOMER` via role middleware.

## profiles
- Purpose: customer address/profile book.
- Routes: `src/modules/profiles/routes/profiles.route.js`
- Controller: `src/modules/profiles/controller/profiles.controller.js`
- Service: `src/modules/profiles/service/profiles.service.js`
- Repository: `src/modules/profiles/repository/profiles.repository.js`
- Validation: `src/modules/profiles/validation/profiles.validation.js`
- Notes:
  - All routes locked to `CUSTOMER` via role middleware.

## workbench
- Purpose: operations dashboard and the largest operational domain.
- Routes: `src/modules/workbench/routes/workbench.route.js`
- Controller: `src/modules/workbench/controller/workbench.controller.js`
- Service: `src/modules/workbench/service/workbench.service.js`
- Repository: `src/modules/workbench/repository/workbench.repository.js`
- Validation: `src/modules/workbench/validation/workbench.validation.js`
- Supporting files:
  - `workbench.selectors.js`
  - `workbench.repository.helpers.js`
  - `workbench.repository.constants.js`
  - `workbench.normalizers.js`
- Functional areas:
  - overview, branches, notifications
  - warehouses, inventory, inventory history, low stock alerts
  - transfers, import receipts, stocktakings
  - faulty products and escalation
  - shifts, POS sales/orders, invoices, warehouse pick requests
  - online orders
  - customers and customer tickets
  - procurement requests and approval history
  - reports and BOD summary

## hr
- Purpose: attendance, payroll, recruitment/candidates.
- Routes: `src/modules/hr/routes/hr.route.js`
- Controller: `src/modules/hr/controller/hr.controller.js`
- Permission style: permission-based only
- Notes:
  - No separate visible service/repository layer in current route map; controller handles orchestration.

## bod
- Purpose: business-development/BOD read APIs.
- Routes: `src/modules/bod/routes/bod.route.js`
- Controller: `src/modules/bod/controller/bod.controller.js`
- Permission style: `requireAnyPermission`
- Functional areas:
  - partners
  - campaigns
  - leads
  - contracts
  - performance summary

## tech
- Purpose: technical service workflows.
- Routes: `src/modules/tech/routes/tech.route.js`
- Controller: `src/modules/tech/controller/tech.controller.js`
- Functional areas:
  - appointments
  - diagnostics
  - escalation
  - parts
  - diagnostic evidence media

## payment
- Purpose: payment provider initiation + callbacks.
- Routes: `src/modules/payment/route/payment.route.js`
- Controller: `src/modules/payment/controller/payment.controller.js`
- Service:
  - `src/modules/payment/service/payment.service.js`
  - `src/modules/payment/service/vnpay.service.js`
- Utils:
  - `src/modules/payment/utils/vnpay.util.js`
  - `src/modules/payment/utils/zalopay.util.js`
- Validation: `src/modules/payment/validation/payment.validation.js`
- Notes:
  - Create endpoints currently do not use auth middleware.
  - Provider callback/IPN endpoints are public by design.

## Domain coverage by requested examples
- `auth`: `Auth`
- `products`: `products`, `content-management`, partly `client`
- `categories`: `content-management`, `client`
- `cart`: `cart`
- `orders`: `client` for customer online orders, `workbench` for ops/POS orders
- `users`: `users`, `access-management`, `Auth`
- `roles`: `access-management`
- `permissions`: `access-management`, seed catalog in `prisma/seed.js`
- `warehouse`: `workbench`
- `inventory`: `workbench`
