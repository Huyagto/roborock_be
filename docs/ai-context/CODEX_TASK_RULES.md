# Codex Task Rules For This Backend Repo

## Repo scope
- This is a backend/API repository only.
- Do not assume frontend code exists here.
- Do not create React, Next.js, or frontend files.
- Do not modify frontend contracts without explicit cross-repo confirmation.

## Allowed files to inspect
- `src/**`
- `prisma/**`
- `scripts/**`
- root config files such as `package.json`, `README.md`, `jsconfig.json`, `prisma.config.ts`
- `storage/**` only when needed for runtime/log inspection

## Ignore during analysis
- `node_modules/**`
- `dist/**`
- `build/**`
- `coverage/**`
- `logs/**`

## Allowed files to edit by default
- `docs/**`
- `AGENTS.md`
- new markdown documentation under root-approved docs folders

## Do not touch unless task explicitly requires it
- `src/modules/**` business logic
- `src/routes/**` API routing
- `src/middleware/**` authz/authn behavior
- `prisma/schema.prisma`
- `prisma/migrations/**`
- payment provider logic
- existing API contracts

## Hard constraints
- Do not refactor modules during documentation tasks.
- Do not change business logic.
- Do not change database schema.
- Do not change API contract.
- If frontend behavior is needed but not present in this repo, write: `frontend verification needed`.

## Preferred workflow
1. Read route files to map endpoints.
2. Read validation files to map request contracts.
3. Read controllers/services/repositories only as needed to infer response/data shape.
4. Read Prisma schema and seed for DB and RBAC context.
5. Document findings without runtime behavior changes.

## Standard task format
Use this structure when assigning backend work to Codex:

```md
Context:
- Backend repo only
- No frontend changes

Goal:
- <clear backend objective>

Constraints:
- No schema change
- No API contract change
- No business-logic refactor

Files to inspect:
- <paths>

Files allowed to edit:
- <paths>

Acceptance criteria:
- <observable outcomes>

Manual test:
- <curl/postman/npm script/sql checks>
```

## Acceptance criteria checklist
- Output stays inside allowed files.
- No unrequested logic changes.
- No route/method/path changes.
- No request/response contract drift.
- Docs match current backend code structure.

## Manual test guidance
- Verify route existence from route files or Swagger.
- Verify validation field names from Zod schemas.
- Verify DB model names from Prisma schema.
- If runtime test is needed:
  - `npm run start` or `npm run dev`
  - inspect `/api/health`
  - inspect `/api-docs.json`

## Escalation rule
- If a requested change would alter both BE and FE expectations, stop and note:
  - `cross-repo contract change`
  - `frontend verification needed`
