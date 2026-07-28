# Backend module boundaries

Each business capability owns its complete request path:

```text
contract -> route -> controller -> service -> repository
```

The public URL may retain `/workbench/...` for compatibility, but URL naming
does not determine module ownership. For example,
`GET /api/workbench/inventory` belongs to `modules/inventory`, while
`GET /api/workbench/overview` belongs to `modules/workbench-core`.

## Folder responsibilities

- `contract`: stable operation IDs and request/response wire schemas.
- `routes`: middleware order and contract-to-controller registration.
- `controller`: HTTP input/output only.
- `service`: use cases, permissions, scope and transactions.
- `repository`: persistence queries owned by the module.
- `domain`: pure policies, labels, transitions and normalizers.
- `validation`: request validation that has not yet moved into a contract.
- `index.js`: the module's application-mount entry only.

Cross-domain infrastructure belongs in `src/shared`, such as operational scope,
notifications and transaction options. A domain must not import from the
removed legacy `modules/workbench` package.

## Frontend trace

The generated manifest connects backend `operationId` values to frontend
gateways. Start from the matching row in
`roborock_fe/docs/architecture/feature-backend-map.md`, then follow the backend
owner shown there.
