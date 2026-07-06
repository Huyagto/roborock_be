# Backend Known Issues

## High

### 1. Payment create endpoints are public and do not require authenticated user context
- Files:
  - `src/modules/payment/route/payment.route.js:8`
  - `src/modules/payment/route/payment.route.js:10`
- Risk:
  - Anyone who can hit the API may attempt payment-session creation with arbitrary order identifiers and amounts.
- Suggestion:
  - Require auth and verify order ownership or backoffice permission before creating payment requests.
- Codex-sized follow-up:
  - Add auth middleware and order ownership validation without changing provider callback endpoints.

### 2. Legacy user management still uses hard roles instead of permission checks
- File:
  - `src/modules/users/routes/users.route.js:13`
  - `src/modules/users/routes/users.route.js:28`
  - `src/modules/users/routes/users.route.js:36`
- Risk:
  - Inconsistent RBAC model and harder delegation/custom permission rollout.
- Suggestion:
  - Migrate to permission middleware matching `access-management`.
- Codex-sized follow-up:
  - Replace `requireRole` with route-specific permission checks and regression-test allowed roles.

### 3. Legacy product admin still uses hard roles instead of permission checks
- File:
  - `src/modules/products/routes/products.route.js:28`
  - `src/modules/products/routes/products.route.js:36`
  - `src/modules/products/routes/products.route.js:50`
- Risk:
  - Same domain is protected differently in `products` vs `content-management`.
- Suggestion:
  - Align on permission-based checks or deprecate one admin surface.
- Codex-sized follow-up:
  - Introduce permission middleware alias for current product-manager roles first.

### 4. Access-management permission semantics are inconsistent with permission names
- Examples:
  - `POST /api/access-management/roles` guarded by `role.update`, not `role.create`
  - `POST /api/access-management/users` guarded by `user.update`, not `user.create`
- File:
  - `src/modules/access-management/routes/access-management.route.js:13`
  - `src/modules/access-management/routes/access-management.route.js:25`
- Risk:
  - RBAC catalog and runtime checks drift apart.
- Suggestion:
  - Match route create actions to `*.create` permissions where those permissions already exist.
- Codex-sized follow-up:
  - Audit and normalize create/update/read permission mapping across access-management routes.

## Medium

### 5. Request logging is unconditional and noisy in app bootstrap
- File:
  - `src/app.js:8`
- Risk:
  - Verbose stdout in production, accidental sensitive URL logging, harder log ingestion.
- Suggestion:
  - Gate logging by environment and move to structured logger.

### 6. CORS allowlist is effectively localhost-only
- File:
  - `src/app.js:12`
- Risk:
  - Non-local frontend environments may fail unless manually patched.
- Suggestion:
  - Move allowed origins to env/config list.
- Note:
  - Exact production FE origins are not present here: `frontend verification needed`.

### 7. Auth middleware loads full role + direct permission graph on every request
- File:
  - `src/middleware/auth.middleware.js:15`
- Risk:
  - Extra database cost for high-traffic APIs.
- Suggestion:
  - Consider slimmer auth context caching or token claims strategy after measuring.

### 8. Error logs are file-based in local storage only
- File:
  - `src/shared/system/error-log.service.js:4`
- Risk:
  - Local-only durability and operational visibility limitations in multi-instance deployment.
- Suggestion:
  - Add centralized logging transport or database-backed audit/error sink.

### 9. Module overlap creates ambiguity for future changes
- Overlaps:
  - `users` vs `access-management/users`
  - `products` vs `content-management/products`
- Risk:
  - Devs may update one path and forget the other.
- Suggestion:
  - Document source-of-truth modules and deprecation plan before feature work.

## Low

### 10. Some source files contain mojibake/encoding artifacts in comments and messages
- Files:
  - `src/app.js`
  - several route/controller files with Vietnamese text
- Risk:
  - Lower readability and maintainability.
- Suggestion:
  - Normalize file encoding to UTF-8 and clean comments/messages.

### 11. SSE endpoint has minimal operational controls
- File:
  - `src/modules/Auth/controller/auth.controller.js`
- Risk:
  - No explicit connection cap / auth refresh strategy / observability noted in current repo.
- Suggestion:
  - Add operational documentation and heartbeat monitoring.

### 12. Customer-only modules still depend on hard role name instead of capability
- Files:
  - `src/modules/cart/routes/cart.route.js`
  - `src/modules/profiles/routes/profiles.route.js`
- Risk:
  - Less flexible if future non-customer actors need scoped support access.
- Suggestion:
  - Keep for now if intentional, otherwise introduce capability-based checks.

## Suggested issue triage order
1. Lock down payment create endpoints.
2. Normalize access-management permission semantics.
3. Migrate legacy role-only admin routes to permission checks.
4. Reduce duplicate admin surfaces or document source of truth.
5. Move CORS config to env.
6. Improve logging/error observability.
