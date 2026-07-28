import express from "express";
import {
  authMiddleware,
  requireAnyPermission,
  requirePermission,
  validate,
} from "@/middleware/index.js";
import * as controller from "@/modules/customer-care/controller/customer-care-operations.controller.js";
import { customerCareOperations } from "@/modules/customer-care/contract/customer-care-operations.contract.js";
import { registerOperationRoute } from "@/shared/contracts/register-operation-route.js";

const router = express.Router();
const canAny = (...permissions) =>
  requireAnyPermission(...permissions);
const canAll = (...permissions) => requirePermission(...permissions);

router.use(authMiddleware);

registerOperationRoute(
  router,
  customerCareOperations.onlineOrders.list,
  canAny("online_order.read", "analytics.read"),
  validate(
    customerCareOperations.onlineOrders.list.request.query,
    "query",
  ),
  controller.listOnlineOrders,
);
registerOperationRoute(
  router,
  customerCareOperations.onlineOrders.updateStatus,
  canAll("online_order.update"),
  validate(
    customerCareOperations.onlineOrders.updateStatus.request.body,
  ),
  controller.updateOnlineOrderStatus,
);
registerOperationRoute(
  router,
  customerCareOperations.onlineOrders.updateDetails,
  canAll("online_order.update"),
  validate(
    customerCareOperations.onlineOrders.updateDetails.request.body,
  ),
  controller.updateOnlineOrderDetails,
);
registerOperationRoute(
  router,
  customerCareOperations.customers.list,
  canAll("customer.read"),
  validate(
    customerCareOperations.customers.list.request.query,
    "query",
  ),
  controller.listCustomers,
);
registerOperationRoute(
  router,
  customerCareOperations.customers.create,
  canAll("customer.update"),
  validate(
    customerCareOperations.customers.create.request.body,
  ),
  controller.createCustomer,
);
registerOperationRoute(
  router,
  customerCareOperations.customers.update,
  canAll("customer.update"),
  validate(
    customerCareOperations.customers.update.request.body,
  ),
  controller.updateCustomer,
);
registerOperationRoute(
  router,
  customerCareOperations.customers.history.get,
  canAll("customer.read"),
  controller.getCustomerCareHistory,
);
registerOperationRoute(
  router,
  customerCareOperations.tickets.list,
  canAny("customer.read", "repair.read", "workflow.approve"),
  validate(
    customerCareOperations.tickets.list.request.query,
    "query",
  ),
  controller.listCustomerTickets,
);
registerOperationRoute(
  router,
  customerCareOperations.tickets.create,
  canAny("customer.read", "repair.create"),
  validate(customerCareOperations.tickets.create.request.body),
  controller.createCustomerTicket,
);
registerOperationRoute(
  router,
  customerCareOperations.tickets.updateStatus,
  canAny(
    "customer.read",
    "repair.update",
    "workflow.approve",
  ),
  validate(
    customerCareOperations.tickets.updateStatus.request.body,
  ),
  controller.updateCustomerTicketStatus,
);

export default router;
