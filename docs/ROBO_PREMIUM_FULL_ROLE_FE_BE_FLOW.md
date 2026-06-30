# RoboPremium FE/BE Role Flow - Current Implementation Status

Last updated: 2026-06-29

This file is now the working status document for the codebase that actually exists in repo.

It does two things:

1. keeps the target enterprise direction visible
2. separates implemented features from roadmap features so developers do not assume unfinished modules already exist

Detailed target business workflow: `../../BUSINESS_FLOW.md`

---

## 1. Current implemented platform scope

Implemented and usable today:

- shared auth
- refresh token via HttpOnly cookie
- permission-aware frontend route access
- access-management backend:
  - roles
  - permissions
  - permission tree
  - user role assignment
  - audit log browsing
- content-management backend:
  - products
  - categories
  - product images
  - banners
  - videos
  - fixed page sections
- public client content APIs:
  - products
  - categories
  - banners
  - videos
  - page sections
- workbench backend:
  - overview
  - branches / warehouses
  - inventory list
  - transfer list / create
  - stocktaking list
  - faulty-product list / status update
  - shift list / open / close
  - POS order list
- realtime via SSE for:
  - role changes
  - permission changes
  - session revoke
  - content changes
- audit log writes for:
  - role create/update
  - role permission replace
  - user role update
  - content create/update/delete operations in content-management

Not implemented as real business modules yet:

- full supervisor workflow domain
- full operations manager workflow domain
- full HR workflow domain
- full BOD approval domain
- full warehouse task engine
- full technical inspection workflow
- return / refund workflow engine
- inventory branch scope enforcement across all domains
- audit query UI
- workflow definition engine

---

## 2. Phase status

### Phase 1 - Audit current code

Done.

Main findings:

- auth was partly role-siloed before
- route guard was only authentication-based before
- PM CMS existed but was still mixed with placeholder logic
- docs and code had drifted apart

### Phase 2 - Normalize auth, apiClient, apiResource, endpoints

Done.

Implemented:

- shared login endpoint: `/api/auth/login`
- refresh cookie rotation flow
- frontend API client retries once on token expiry
- endpoint registry is in shared layer
- added `src/shared/api/apiResource.js` alias to align naming with architecture docs

### Phase 3 - Normalize permission and route guard

Done.

Implemented:

- shared route permission map
- guard for `/admin/*` and `/staff/*`
- redirect to first valid dashboard by role + permission
- wrong-route access now gets redirected instead of rendering placeholder content

### Phase 4 - Normalize StaffShell and AdminShell

Done for current placeholder scope.

Implemented:

- shared route protection
- permission-filtered PM console navigation
- shared shell primitive reused by admin/staff placeholder routes

Still missing:

- business-complete module shells for non-placeholder domains
- final shell adoption inside every future enterprise module

### Phase 5 - Migrate features by role

Partially done.

Done:

- Product Manager CMS is functional for website content scope
- System Admin access-management APIs are functional
- Role workbench pages now use real API/data for operations, supervisor, HR, BOD, POS, service, tech, warehouse

Still missing:

- advanced business actions and workflows per role

### Phase 6 - Workflow and status transition

Partially done.

Done:

- product/content CRUD validates core integrity such as slug/category/media requirements

Still missing:

- generic workflow engine
- adjacent-level approval routing
- branch-scoped workflow ownership
- return/refund transfer lifecycle enforcement per enterprise spec

### Phase 7 - Audit

Done for active modules.

Implemented now:

- access-management mutation audit
- content-management mutation audit
- access-management audit log read API
- system-admin audit log viewer
- standard-role-only access catalog for FE/BE
- grouped permission tree for access-management UI

Still missing:

- audit coverage for future modules not yet built

### Phase 8 - Realtime

Done for active modules.

Implemented now:

- SSE endpoint for authenticated users
- role / permission / session events
- content update events
- frontend event bridge for PM CMS refresh

Still missing:

- richer notification center UX
- event fanout for future business modules

### Phase 9 - Test all roles

Partially done.

Done:

- backend smoke for health, shared login, PM content API
- frontend production build

Still missing:

- complete browser flow tests for every role
- permission denied matrix
- branch scope matrix
- reconnect / SSE endurance tests

---

## 3. Active role handling in code today

### Implemented access routing

- `SYSTEM_ADMIN` -> `/admin/system-admin`
- `PRODUCT_MANAGER` -> `/admin/product-manager`
- `OPERATIONS_MANAGER` -> `/admin/operations`
- `STORE_SUPERVISOR` -> `/admin/supervisor`
- `HR_MANAGER` -> `/admin/hr`
- `BOD` -> `/admin/bdo`
- `POS_STAFF` -> `/staff/pos-staff`
- `CUSTOMER_SERVICE_STAFF` -> `/staff/service-staff`
- `TECHNICAL_STAFF` -> `/staff/tech-staff`
- `WAREHOUSE_STAFF` -> `/staff/warehouse-staff`
- `CUSTOMER` -> `/`

### Reality check

Only these roles currently have real backend modules behind them:

- `SYSTEM_ADMIN`
- `PRODUCT_MANAGER`
- `OPERATIONS_MANAGER`
- `STORE_SUPERVISOR`
- `HR_MANAGER`
- `BOD`
- `POS_STAFF`
- `CUSTOMER_SERVICE_STAFF`
- `TECHNICAL_STAFF`
- `WAREHOUSE_STAFF`

These role routes now have workbench-style data pages, but they are not yet full enterprise workflow modules.

---

## 4. Active backend modules in repo

Current mounted modules:

- `auth`
- `users`
- `products`
- `content-management`
- `client`
- `access-management`
- `workbench`

These are the modules developers should treat as live application scope right now.

---

## 5. Active frontend architecture in repo

Current frontend shared layers:

- `src/shared/api/client.js`
- `src/shared/api/endpoints.js`
- `src/shared/api/resource.js`
- `src/shared/api/apiResource.js`
- `src/shared/lib/access.js`
- `src/shared/config/navigation.js`
- `src/shared/config/routeAccess.js`
- `src/shared/config/roleDashboard.js`

Current main feature areas with real integration:

- login/auth context
- permissions
- access-management permission tree
- realtime client
- content-management
- customer pages using public content APIs

---

## 6. Implemented realtime events

Live today:

- `permission.changed`
- `role.changed`
- `session.revoked`
- `product.updated`
- `category.updated`
- `content.banner.updated`
- `content.video.updated`
- `content.section.updated`

---

## 7. Implemented audit coverage

Live today:

- `role.create`
- `role.update`
- `role.permissions.replace`
- `user.role.update`
- `category.create`
- `category.update`
- `category.archive`
- `product.create`
- `product.update`
- `product.delete`
- `product-image.create`
- `product-image.update`
- `product-image.delete`
- `product-image.primary`
- `banner.create`
- `banner.update`
- `banner.delete`
- `video.create`
- `video.update`
- `video.delete`
- `page-section.update`

---

## 8. Remaining roadmap by priority

### Priority A

1. Split PM CMS into clearer top-level modules
2. Finish cleaning broken Vietnamese/mis-encoded strings in large FE files
3. Add richer filters and export option for audit log viewer
4. Add audit coverage to future business domains

### Priority B

1. Add hook-based data layer for PM CMS panels
2. Add browser-level role test matrix
3. Add notification center using realtime events

### Priority C

1. Build supervisor domain
2. Build operations domain
3. Build HR domain
4. Build BOD approvals
5. Build workflow engine
6. Build branch scope enforcement across all business domains

---

## 9. Latest verification

Verified in this implementation round:

- backend app import passed
- `GET /api/health` passed
- `POST /api/auth/login` passed
- authenticated `GET /api/content-management/products?limit=1` passed
- frontend `npm run build` passed

---

## 10. Rule for future work

Do not treat roadmap sections as if they are already implemented.

When adding new code:

1. work only from mounted modules and real schemas
2. extend shared auth / access / audit / realtime layers instead of duplicating them
3. update this file after each meaningful phase so status stays truthful
- system-admin audit log viewer on frontend
- shared placeholder management shell for admin/staff routes
