# Backend Structure Guide

## Intended layering
- `routes`: define endpoint path + middleware chain
- `controller`: translate HTTP request to service call and shape HTTP response
- `service`: business rules, orchestration, transactional intent
- `repository`: Prisma/database access
- `validation`: Zod input schemas

## Current conventions seen in repo
- Controllers usually call `success()` helper.
- Controllers forward errors with `next(err)`.
- Services usually return domain objects or paginated data.
- Repositories use Prisma and often include relation loading.
- Some modules are stricter than others:
  - `workbench`, `products`, `content-management`, `users`, `Auth` fit the layered pattern best.
  - `hr`, `bod`, `tech` are thinner and more controller-centric.

## Where validation should live
- Request contract validation should stay in `validation/*.validation.js`.
- Route should call `validate(schema, "body" | "query")`.
- Avoid validation logic being duplicated inside controller/service unless it is true business validation.

## Where Prisma access should live
- Preferred location: repository layer.
- Acceptable exception: thin modules that currently query Prisma directly from controller/service.
- Do not scatter identical Prisma query fragments across controllers.

## Error handling format
- Use `src/shared/responses/error.js`
- Standard error body:
  - `success: false`
  - `error.code`
  - `error.message`
  - optional `error.details`
- Validation errors:
  - status `400`
  - code `VALIDATION_ERROR`
- Permission errors:
  - status `403`
  - code `PERMISSION_DENIED` or `FORBIDDEN`
- Auth errors:
  - status `401`
  - code commonly `UNAUTHORIZED`

## Success handling format
- Use `src/shared/responses/success.js`
- Standard success body:
  - `success: true`
  - `message`
  - `data`

## Authz placement
- `authMiddleware` should run before role/permission middleware.
- Route-level permission middleware is the current norm for protected modules.
- Avoid FE-only access control assumptions.

## Module design guidance for future backend tasks
- Add route in module route file.
- Add request schema in module validation file.
- Keep controller thin.
- Add or extend service for business rules.
- Add repository methods for Prisma queries.
- Reuse `success`/`error` helpers.
- Reuse centralized auth/permission middleware.

## File placement guide
- New operational APIs: likely `src/modules/workbench`
- New RBAC admin APIs: `src/modules/access-management`
- New customer storefront APIs: `src/modules/client`
- New CMS APIs: `src/modules/content-management`
- New shared middleware: `src/middleware`
- New DB tables: `prisma/schema.prisma` plus migration

## Known structural overlaps
- Product admin exists in both `products` and `content-management`
- User admin exists in both `users` and `access-management`
- This should be treated as legacy overlap, not something to refactor blindly

## Task safety guide
- Do not change business logic unless requested.
- Do not refactor whole modules unless requested.
- Do not change schema or API contract from documentation tasks.
