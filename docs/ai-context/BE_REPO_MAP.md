# Backend Repo Map

## Scope
- This repository is backend/API only.
- No frontend code was analyzed.
- If a behavior depends on FE routing, UI flow, or request usage pattern: `frontend verification needed`.

## Top-level structure
- `src/server.js`: HTTP server bootstrap and port binding.
- `src/app.js`: Express app setup, request logging, CORS, JSON parser, Swagger, `/api` mount, error middleware.
- `src/routes/index.js`: Root API router and `/health`.
- `src/modules/`: Business modules grouped by domain.
- `src/middleware/`: Auth, role, permission, upload, validation, error handling.
- `src/config/`: Env, Prisma, JWT, Cloudinary.
- `src/shared/`: Response helpers, mail/shipping/audit/realtime/cache/system utilities.
- `src/docs/`: Swagger definitions.
- `prisma/schema.prisma`: Main database schema.
- `prisma/migrations/`: DB migrations.
- `prisma/seed.js`: Seed data, role-permission catalog, demo users/orders/inventory/content.
- `scripts/`: Operational/import/debug scripts.
- `storage/`: Runtime file storage, including logs.

## Runtime entrypoints
- Server entry: `src/server.js`
- Express app entry: `src/app.js`
- API base path: `/api`
- Swagger JSON: `/api-docs.json`
- Swagger UI: `/api-docs`
- Health check: `/api/health`

## Main backend modules
- `Auth`: register/login/refresh/logout/current user/password reset/Google login.
- `users`: legacy role-based staff user CRUD.
- `products`: public + product-manager product CRUD.
- `content-management`: permission-based product/category/banner/video/page-section CMS.
- `client`: client-facing catalog/content/orders/tickets/notifications.
- `access-management`: roles, permissions, branches, user branch assignment, logs.
- `cart`: customer cart.
- `profiles`: customer address/profile book.
- `workbench`: operations/POS/inventory/orders/customers/tickets/reports/procurement.
- `hr`: attendance, payroll, recruitment.
- `bod`: partners, campaigns, leads, contracts, performance summary.
- `tech`: technical service, diagnostics, evidence upload, parts.
- `payment`: ZaloPay and VNPay endpoints.

## Where core concerns live
### Config and env
- Env loader: `src/config/env.js`
- Prisma client: `src/config/prisma.js`
- JWT helpers: `src/config/jwt.js`
- Cloudinary config: `src/config/cloudinary.js`

### Auth and authorization
- Auth token verification: `src/middleware/auth.middleware.js`
- Hard role check: `src/middleware/role.middleware.js`
- All-required permission check: `src/middleware/permission.middleware.js`
- Any-of permission check: `src/middleware/permission-any.middleware.js`
- Role constants: `src/shared/constants/roles.js`

### Validation
- Generic Zod validation middleware: `src/middleware/validation.middleware.js`
- Per-module validation schemas:
  - `src/modules/Auth/validation`
  - `src/modules/users/validation`
  - `src/modules/products/validation`
  - `src/modules/content-management/validation`
  - `src/modules/client/validation`
  - `src/modules/access-management/validation`
  - `src/modules/workbench/validation`
  - `src/modules/profiles/validation`
  - `src/modules/cart/validation`
  - `src/modules/payment/validation`

### Upload/media
- Image upload middleware: `src/middleware/upload.middleware.js`
- Media upload middleware: same file, exported as `mediaUpload`

### Responses and errors
- Success envelope: `src/shared/responses/success.js`
- Error envelope: `src/shared/responses/error.js`
- Global error middleware: `src/middleware/error.middleware.js`
- Error log persistence: `src/shared/system/error-log.service.js`

## Module folder pattern
Common pattern inside a module:
- `index.js`: exports router
- `routes/*.route.js`: endpoint declarations + middleware wiring
- `controller/*.controller.js`: HTTP adapter
- `service/*.service.js`: business logic
- `repository/*.repository.js`: Prisma/data access
- `validation/*.validation.js`: request validation

Not every module implements every layer, but this is the dominant structure.

## Ignored/non-analysis areas
- `node_modules/`
- `dist/`
- `build/`
- `coverage/`
- `logs/`

## Quick navigation
- RBAC-focused work: start at `src/middleware`, `src/modules/access-management`, `prisma/seed.js`
- API contract work: start at `src/routes/index.js`, module route files, `src/docs/*.swagger.js`
- Database work: start at `prisma/schema.prisma`, then `prisma/migrations`, then repositories
- Ops/inventory work: start at `src/modules/workbench`
