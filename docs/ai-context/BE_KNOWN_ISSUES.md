# Backend Known Issues

## High

No unresolved high-severity contract issue is currently documented. Payment creation is authenticated and verifies order access. Legacy `/users` and `/products` modules have been retired in favor of their canonical domain modules.

## Medium

### 5. CORS requires deployment configuration
- File:
  - `src/config/env.js`
  - `src/app.js`
- Risk:
  - Non-local frontend environments fail unless `CORS_ORIGINS` contains their comma-separated origins.
- Note:
  - Exact production FE origins are not present here: `frontend verification needed`.

### 6. Auth middleware loads full role + direct permission graph on every request
- File:
  - `src/middleware/auth.middleware.js:15`
- Risk:
  - Extra database cost for high-traffic APIs.
- Suggestion:
  - Consider slimmer auth context caching or token claims strategy after measuring.

### 7. Error logs are file-based in local storage only
- File:
  - `src/shared/system/error-log.service.js:4`
- Risk:
  - Local-only durability and operational visibility limitations in multi-instance deployment.
- Suggestion:
  - Add centralized logging transport or database-backed audit/error sink.

## Low

### 9. Some source files contain mojibake/encoding artifacts in comments and messages
- Files:
  - `src/app.js`
  - several route/controller files with Vietnamese text
- Risk:
  - Lower readability and maintainability.
- Suggestion:
  - Normalize file encoding to UTF-8 and clean comments/messages.

### 10. SSE endpoint has minimal operational controls
- File:
  - `src/modules/Auth/controller/auth.controller.js`
- Risk:
  - No explicit connection cap / auth refresh strategy / observability noted in current repo.
- Suggestion:
  - Add operational documentation and heartbeat monitoring.

### 11. Customer-only modules still depend on hard role name instead of capability
- Files:
  - `src/modules/cart/routes/cart.route.js`
  - `src/modules/profiles/routes/profiles.route.js`
- Risk:
  - Less flexible if future non-customer actors need scoped support access.
- Suggestion:
  - Keep for now if intentional, otherwise introduce capability-based checks.

## Suggested issue triage order
1. Configure `CORS_ORIGINS` for each deployed frontend.
2. Measure and optimize auth permission loading.
3. Improve logging/error observability.
