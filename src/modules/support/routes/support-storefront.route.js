import express from "express";
import {
  authMiddleware,
  createRateLimiter,
  customerMediaUpload,
  requirePermission,
  validate,
  validateUploadSignatures,
} from "@/middleware/index.js";
import { supportStorefrontOperations } from "@/modules/support/contract/support-storefront.contract.js";
import * as controller from "@/modules/support/controller/support-storefront.controller.js";
import { registerOperationRoute } from "@/shared/contracts/register-operation-route.js";

const router = express.Router();

registerOperationRoute(
  router,
  supportStorefrontOperations.tickets.list,
  authMiddleware,
  requirePermission("warranty.read_self"),
  validate(
    supportStorefrontOperations.tickets.list.request.query,
    "query",
  ),
  controller.listCustomerTickets,
);
registerOperationRoute(
  router,
  supportStorefrontOperations.tickets.attachments.list,
  authMiddleware,
  controller.listCustomerTicketAttachments,
);
registerOperationRoute(
  router,
  supportStorefrontOperations.tickets.attachments.upload,
  authMiddleware,
  createRateLimiter({ windowMs: 60_000, max: 10 }),
  customerMediaUpload.array("files", 5),
  validateUploadSignatures,
  controller.uploadCustomerTicketAttachments,
);
registerOperationRoute(
  router,
  supportStorefrontOperations.tickets.getByReference,
  authMiddleware,
  requirePermission("warranty.read_self"),
  controller.getCustomerTicketDetail,
);
registerOperationRoute(
  router,
  supportStorefrontOperations.assistant.analyze,
  authMiddleware,
  validate(
    supportStorefrontOperations.assistant.analyze.request.body,
  ),
  controller.analyzeSupportAssistant,
);
registerOperationRoute(
  router,
  supportStorefrontOperations.assistant.createTicket,
  authMiddleware,
  validate(
    supportStorefrontOperations.assistant.createTicket.request.body,
  ),
  controller.createCustomerTicketWithAssistant,
);
registerOperationRoute(
  router,
  supportStorefrontOperations.tickets.create,
  authMiddleware,
  validate(
    supportStorefrontOperations.tickets.create.request.body,
  ),
  controller.createCustomerTicket,
);

export default router;
