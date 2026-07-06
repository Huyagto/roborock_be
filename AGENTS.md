# Backend Repo Agent Rules

- This repo is backend/API only.
- Do not create or modify frontend code.
- Do not create React or Next.js files.
- Default safe edit area for documentation tasks: `docs/**` and `AGENTS.md`.
- Do not change business logic, module structure, Prisma schema, migrations, or API contracts unless explicitly requested.
- Ignore `node_modules`, `dist`, `build`, `coverage`, and `logs` during analysis.
- If a task depends on frontend behavior or usage that is not present here, write `frontend verification needed`.
- For backend analysis:
  - read route files first
  - read validation files second
  - read controllers/services/repositories only as needed
  - read Prisma schema and seed for DB/RBAC context
- Treat backend permission checks as source of truth; FE-only gating is not sufficient.
- Do not change contract one-sidedly across repos.
