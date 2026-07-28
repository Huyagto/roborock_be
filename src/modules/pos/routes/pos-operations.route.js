import express from "express";
import {
  authMiddleware,
  requireAnyPermission,
  requirePermission,
  validate,
} from "@/middleware/index.js";
import * as controller from "@/modules/pos/controller/pos-operations.controller.js";
import { posOperations } from "@/modules/pos/contract/pos-operations.contract.js";
import { registerOperationRoute } from "@/shared/contracts/register-operation-route.js";

const router = express.Router();
const canAny = (...permissions) =>
  requireAnyPermission(...permissions);
const canAll = (...permissions) => requirePermission(...permissions);

router.use(authMiddleware);

registerOperationRoute(
  router,
  posOperations.orders.list,
  canAny(
    "pos.sale.read",
    "pos.sale.create",
    "analytics.read",
    "user.read",
  ),
  validate(posOperations.orders.list.request.query, "query"),
  controller.listPosOrders,
);
registerOperationRoute(
  router,
  posOperations.sales.create,
  canAll("pos.sale.create"),
  validate(posOperations.sales.create.request.body),
  controller.createPosSale,
);
registerOperationRoute(
  router,
  posOperations.orders.updateStatus,
  canAny("pos.sale.create", "pos.sale.read"),
  validate(posOperations.orders.updateStatus.request.body),
  controller.updatePosOrderStatus,
);
registerOperationRoute(
  router,
  posOperations.orders.cancel,
  canAny("pos.sale.create", "pos.sale.read"),
  validate(posOperations.orders.cancel.request.body),
  controller.cancelPosOrder,
);
registerOperationRoute(
  router,
  posOperations.orders.invoice.get,
  canAny("pos.sale.read", "pos.sale.create", "analytics.read"),
  controller.getPosOrderInvoice,
);
registerOperationRoute(
  router,
  posOperations.orders.invoice.export,
  canAny("pos.sale.read", "pos.sale.create", "analytics.read"),
  validate(
    posOperations.orders.invoice.export.request.query,
    "query",
  ),
  controller.exportPosOrderInvoice,
);

export default router;
