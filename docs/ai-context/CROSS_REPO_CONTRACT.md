# Cross-Repo Contract

## Repo boundary
- This repository is backend/API only.
- Frontend usage cannot be fully confirmed here.
- For any FE screen, route naming convention, payload assumption, or UI workflow dependency: `frontend verification needed`.

## Backend API surfaces exposed by this repo
- `/api/auth`
- `/api/users`
- `/api/products`
- `/api/content-management`
- `/api/client`
- `/api/access-management`
- `/api/cart`
- `/api/workbench`
- `/api/hr`
- `/api/bod`
- `/api/tech`
- `/api/profiles`
- `/api/payment`
- `/api/health`

## Likely frontend-facing surfaces
- Public/storefront:
  - `/api/client/*`
  - `/api/auth/*`
  - `/api/cart/*`
  - `/api/profiles/*`
  - `/api/payment/*`
- Admin/backoffice:
  - `/api/content-management/*`
  - `/api/access-management/*`
  - `/api/workbench/*`
  - `/api/hr/*`
  - `/api/bod/*`
  - `/api/tech/*`
- Exact frontend route-to-endpoint mapping: `frontend verification needed`

## Cross-repo safety rule
- Do not change backend request/response contract unilaterally.
- Do not rename fields, paths, methods, statuses, or enum values without FE coordination.
- Do not remove legacy endpoints until FE migration is confirmed.

## Areas needing FE confirmation
- Which product admin surface FE actually uses:
  - `/api/products`
  - `/api/content-management/products`
- Which user admin surface FE actually uses:
  - `/api/users`
  - `/api/access-management/users`
- Whether payment create endpoints are called only after authenticated checkout
- Which page-section keys and content keys are rendered by FE
- How online order statuses are displayed and progressed in FE

## Contract change checklist
Before changing any BE contract:
1. Identify all affected endpoints.
2. Identify affected FE consumers.
3. Confirm payload compatibility.
4. Confirm enum/status compatibility.
5. Confirm migration or versioning strategy.

## Backend-only changes that are usually safe
- Internal refactor with identical contract
- Query optimization with identical response
- Logging/observability improvements
- Additional docs
- New permission checks if aligned with intended existing access policy

## Unsafe without FE coordination
- Path rename
- Method change
- response field rename/removal
- request field rename/removal
- validation tightening on existing public endpoints
- enum/status change
- pagination shape change
