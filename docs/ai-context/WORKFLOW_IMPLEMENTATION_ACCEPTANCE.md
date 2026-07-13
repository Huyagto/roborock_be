# Workflow implementation acceptance

Date: 2026-07-12

## Completed scope

- Shifts, attendance and payroll are absent from the active schema and database.
- Payment attempts, signed callbacks, idempotency, active sandbox reconciliation and refunds are durable.
- Negative inventory remains allowed so customer demand is preserved; shortages and alerts drive replenishment.
- Stocktaking requires counting, store review, optimistic-lock confirmation and posting before inventory changes.
- Transfers reserve stock and record immutable partial dispatch/receipt movements, damage, missing stock and Operations discrepancy resolution.
- Transfer discrepancy resolution posts one of three durable outcomes: loss write-off, found stock at destination, or return to source.
- Procurement records a live all-branch sourcing snapshot and justification before BOD approval.
- Purchase orders support multiple actual receipts with count, QC and posting stages.
- Posted receipts propose FIFO customer-order allocations before assigning remaining stock to approved shortages.
- Warehouse confirms or cancels proposals; confirmation reserves inventory and records allocated quantity on the order line.
- Goods receipts retain supplier invoice metadata, lot numbers, serial lists and calculated landed unit cost.
- Customers can create, attach evidence to and track only their own return, exchange or warranty cases.
- After-sales supports inspection, repair, exchange, sandbox refund, replacement order and immutable history.
- Faulty products can be returned to suppliers through Operations, BOD, RMA, warehouse shipment and settlement.
- Workflow Center exposes permission-filtered detail forms for receiving, refund, replacement, evidence and supplier-return tasks.
- Transfer history exposes immutable dispatch/receipt movements and per-product damaged/missing quantities.
- Allocation history exposes confirmed and cancelled proposals separately from the pending queue.
- Payment reconciliation persists manual and scheduled run summaries for operational review.
- BOD procurement detail displays the captured all-branch sourcing snapshot before approval.

## Safety and verification

- Shipping remains mock/sandbox; these workflows do not create real carrier orders.
- Payment provider integration remains sandbox-configured.
- Payment reconciliation runs on a configurable cron, prevents overlapping runs and alerts Operations after three consecutive provider errors.
- Browser E2E verified Operations login/workflow loading and customer login/order loading/after-sales submission with zero console errors.
- Browser smoke also verified Supervisor, BOD, Customer Service and Technical dashboards render under their seeded permissions; Supervisor clean-state console had zero errors.
- Prisma migrations, schema diff, database workflow tests, smoke checks, frontend lint and production build are acceptance gates.

## Compatibility

Legacy `/workbench` routes remain compatibility facades. Transfer, stocktaking and procurement transitions use the shared inventory workflow policy; newer domains own dedicated routes and state machines.

- Direct `POST /workbench/import-receipts` is removed. `GET` remains read-only for historical receipts; all new supplier receiving must pass purchase order, physical count, QC and inventory posting.
- Frontend transfer surfaces are consolidated: outbound queue handles customer picks, transfer history handles physical execution/allocation, and Operations transfer hub handles sourcing, creation and discrepancies.

## Closed-loop hardening (2026-07-13)

- Confirmed allocations are consumed when a pick completes and released when an eligible order is cancelled; inventory reservation and order-line allocation totals are updated atomically.
- Approved transfers can be cancelled before dispatch with reserved stock rolled back. Discrepancy resolution must cover every missing unit exactly once.
- Receipt serials are globally unique records. Picking assigns available serials to the exact online/POS order line, and after-sales verifies ownership against that line.
- Warranty requests require a completed sale, available purchased quantity and an active product warranty period. Duplicate active claims for the same serial are rejected.
- Receiving an after-sales item moves accepted quantity into faulty stock with an inventory ledger entry; repair completion releases that faulty quantity.
- Supplier settlement is quantity-based per return line. Replacement commitments remain open until Warehouse records actual replacement receipt, which posts stock and a receipt ledger entry.
- Supplier replacement receiving has its own Warehouse permission and does not grant financial settlement authority.

## Roborock Vietnam policy alignment (2026-07-13)

- Warranty eligibility snapshots the official source URL, purchase date, component type and applicable expiry at case creation.
- Main devices use the product warranty (24-month fallback); batteries use 12 months and accessories use 6 months.
- One-to-one exchange is limited to 15 days, requires an intact original box and a verified serial for the main device.
- Customer returns and refunds are exceptional rather than a default published benefit; only BOD can approve the return/refund path.
- Rejection requires a standardized reason code and an assessment note.
- Case records persist inspection and resolution SLA deadlines in business days.
- Purchase receipts cannot reserve accepted quantities above the remaining PO quantity, including other unposted receipts.
- Warehouse users can only read and mutate purchase/supplier-return records belonging to their branch scope.
- Open supplier returns reserve faulty quantity so the same units cannot be placed into multiple return cases.
- Supplier settlements are immutable per-type rows; credit, refund and replacement can coexist for one returned item without overwriting history.

## Security and operational hardening (2026-07-13)

- Shipping simulation and knowledge-management routes are permission-gated; customer accounts cannot read carrier PII or mutate delivery state.
- Electronic checkout creates the durable order before the provider attempt, rejects duplicate/full payments and requires payment success before fulfilment.
- Refresh tokens are cookie-only and are never returned to frontend JavaScript or stored in browser local storage.
- CORS supports `Idempotency-Key`, validates configured origins and fails startup on unsafe production configuration.
- Authentication/recovery, chat and media uploads are rate-limited; accepted upload content is verified by file signature.
- Realtime SSE connections are capped, heartbeated and forcibly recycled; backend errors are emitted as structured JSON for centralized collection.
- Cart/profile authorization is capability-based, and authentication selects only the permission graph required for the request.
