# Product Manager CMS - FE Refactor Status

Last updated: 2026-06-29

## 1. Scope

This document tracks the real implementation status of the Product Manager CMS frontend.

The active scope in repo today is:

- Product content CRUD
- Category content CRUD
- Website media CRUD:
  - banners
  - videos
- Fixed page section content editing
- Shared login
- Permission-aware route access
- Client preview beside CMS when useful
- Realtime refresh signal for content/access changes

Out of scope for the current implementation:

- Product pricing workflow approval
- Promotion workflow
- Supplier assignment
- SEO advanced tooling
- Publishing scheduler
- Version restore UI
- Branch selling availability
- Warranty policy manager
- Serial policy manager

## 2. What is already done

### UX

- Product editing uses a large drawer instead of a tiny side form.
- Product images are managed inside the same product editing flow.
- Banner and video are grouped under one CMS area: `Media website`.
- Client preview appears only for sections where preview is useful.
- Shared login is used for all roles; redirect is based on role + permission.

### Architecture

- Shared API client exists in `roborock_fe/src/shared/api/client.js`
- Shared endpoint registry exists in `roborock_fe/src/shared/api/endpoints.js`
- Shared resource wrapper exists in:
  - `roborock_fe/src/shared/api/resource.js`
  - `roborock_fe/src/shared/api/apiResource.js`
- Route permission map exists in `roborock_fe/src/shared/config/routeAccess.js`
- Auth guard redirects users away from routes they do not have permission to access.
- Shared placeholder management shell exists for admin/staff role pages.

### Realtime

- Frontend listens to SSE via `/api/auth/events`
- Auth layer dispatches browser event `robo:realtime`
- Product Manager CMS remounts and refetches current panel when content/access events arrive
- Access Management can refetch around role/permission/content changes

### System Admin

- Access control view supports:
  - roles
  - permission catalog
  - user role assignment
  - audit log browsing

## 3. What is partially done

### PM CMS navigation

Current UI is still a single module page with internal section switching:

- overview
- products
- categories
- media
- sections

This works, but it is not yet the final top-module experience described in the larger enterprise flow doc.

### Admin / Staff shell

Route guard and redirect are correct now, but non-PM admin/staff pages are still mostly placeholder shells.

They are safe to access by permission, but they are not yet business-complete modules.

## 4. What still remains

### High priority

1. Split Product Manager into clearer top modules:
   - Tong quan
   - San pham
   - Noi dung cua hang
   - Bao cao
2. Move PM local section state into URL state where useful.
3. Add empty/loading/error polish for every CMS panel.
4. Replace remaining broken Vietnamese strings in `OverviewPage.jsx`.

### Medium priority

1. Add dedicated hooks per PM panel instead of keeping data loading logic inside one large page file.
2. Add richer realtime reactions:
   - highlight incoming updates
   - preserve form draft when passive refresh happens
3. Add PM activity timeline using backend audit logs.

### Future roadmap

1. Publishing schedule UI
2. Version restore UI
3. Promotion and pricing workflow UI
4. Supplier assignment UI
5. Branch availability UI

## 5. Files currently central to PM CMS

- `roborock_fe/src/features/content-management/overview/OverviewPage/OverviewPage.jsx`
- `roborock_fe/src/features/content-management/layout/SideNav/SideNav.jsx`
- `roborock_fe/src/features/content-management/layout/TopNav/TopNav.jsx`
- `roborock_fe/src/features/content-management/config/contentManagementNavigation.js`
- `roborock_fe/src/features/content-management/api/contentManagementApi.js`
- `roborock_fe/src/shared/api/client.js`
- `roborock_fe/src/shared/api/endpoints.js`
- `roborock_fe/src/shared/api/resource.js`
- `roborock_fe/src/shared/api/apiResource.js`
- `roborock_fe/src/shared/config/routeAccess.js`
- `roborock_fe/src/shared/lib/access.js`

## 6. Validation checklist

The PM CMS frontend should be considered stable for the current scope only when:

- login works through `/api/auth/login`
- refresh uses HttpOnly cookie flow
- PM can access `/admin/product-manager`
- non-PM users are redirected away from PM route
- CMS lists can load through shared API client
- create/update/delete in PM CMS refetch correctly
- content/access realtime event causes panel refresh
- `npm run build` passes

## 7. Latest verification

Verified in this round:

- frontend build passed
- shared login + redirect path logic is active
- permission-aware route guard is active
- realtime refresh bridge for PM CMS is active
