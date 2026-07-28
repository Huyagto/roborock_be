import wrap from "@/shared/controllers/success-handler.js";
import * as service from "../service/purchase-orders.service.js";
export const list = wrap("Purchase orders retrieved", (req) =>
  service.list(req.user.id, req.validated),
);
export const get = wrap("Purchase order retrieved", (req) =>
  service.get(req.user.id, req.params.id),
);
export const action = wrap("Purchase order updated", (req) =>
  service.action(req.user.id, req.params.id, req.params.action, req.validated),
);
export const createReceipt = wrap(
  "Goods receipt created",
  (req) =>
    service.createReceipt(
      req.user.id,
      req.params.id,
      req.validated,
      req.get("Idempotency-Key"),
    ),
  201,
);
export const receiptAction = wrap("Goods receipt updated", (req) =>
  service.receiptAction(
    req.user.id,
    req.params.id,
    req.params.receiptId,
    req.params.action,
    req.validated,
  ),
);
export const addReceiptEvidence = wrap(
  "Goods receipt evidence added",
  (req) =>
    service.addReceiptEvidence(
      req.user.id,
      req.params.id,
      req.params.receiptId,
      req.validated,
    ),
  201,
);
export const receiptReceiverOptions = wrap(
  "Eligible warehouse staff retrieved",
  (req) =>
    service.receiptReceiverOptions(
      req.user.id,
      req.params.id,
      req.params.receiptId,
    ),
);
export const assignReceiptReceiver = wrap(
  "Goods receipt receiver assigned",
  (req) =>
    service.assignReceiptReceiver(
      req.user.id,
      req.params.id,
      req.params.receiptId,
      req.validated.warehouseStaffId,
    ),
);
