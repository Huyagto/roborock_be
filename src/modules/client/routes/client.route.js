import express from "express";
import * as controller from "@/modules/client/controller/client.controller.js";
import * as validation from "@/modules/client/validation/client.validation.js";
import { authMiddleware, createRateLimiter, customerMediaUpload, requirePermission, validate, validateUploadSignatures } from "@/middleware/index.js";

const router = express.Router();

router.get("/categories", validate(validation.categoryQuerySchema, "query"), controller.listCategories);
router.get("/categories/:slug", controller.getCategoryBySlug);
router.get("/branches", controller.listBranches);
router.get("/products", validate(validation.productQuerySchema, "query"), controller.listProducts);
router.get("/products/:slug", controller.getProductBySlug);
router.get("/banners", validate(validation.bannerQuerySchema, "query"), controller.listBanners);
router.get("/videos", validate(validation.videoQuerySchema, "query"), controller.listVideos);
router.get("/page-sections", validate(validation.pageSectionQuerySchema, "query"), controller.listPageSections);
router.get("/page-sections/:key", controller.getPageSection);
router.get("/notifications", authMiddleware, requirePermission("notification.read"), validate(validation.notificationQuerySchema, "query"), controller.listNotifications);
router.patch("/notifications/read-all", authMiddleware, requirePermission("notification.update"), controller.markAllNotificationsRead);
router.patch("/notifications/:id/read", authMiddleware, requirePermission("notification.update"), controller.markNotificationRead);
router.patch("/notifications/:id", authMiddleware, requirePermission("notification.update"), validate(validation.notificationStatusSchema), controller.updateNotificationStatus);
router.get("/tickets", authMiddleware, requirePermission("warranty.read_self"), validate(validation.customerTicketQuerySchema, "query"), controller.listCustomerTickets);
router.get("/tickets/:id/attachments", authMiddleware, controller.listCustomerTicketAttachments);
router.post("/tickets/:id/attachments", authMiddleware, createRateLimiter({ windowMs: 60_000, max: 10 }), customerMediaUpload.array("files", 5), validateUploadSignatures, controller.uploadCustomerTicketAttachments);
router.get("/tickets/:reference", authMiddleware, requirePermission("warranty.read_self"), controller.getCustomerTicketDetail);
router.post("/support-assistant/analyze", authMiddleware, validate(validation.supportAssistantAnalyzeSchema), controller.analyzeSupportAssistant);
router.post("/support-assistant/tickets", authMiddleware, validate(validation.supportAssistantTicketCreateSchema), controller.createCustomerTicketWithAssistant);
router.post("/tickets", authMiddleware, validate(validation.customerTicketCreateSchema), controller.createCustomerTicket);
router.post("/orders", authMiddleware, validate(validation.onlineOrderCreateSchema), controller.createOnlineOrder);
router.get("/orders", authMiddleware, validate(validation.onlineOrderQuerySchema, "query"), controller.listOnlineOrders);
router.get("/orders/me", authMiddleware, validate(validation.onlineOrderQuerySchema, "query"), controller.listOnlineOrders);
router.get("/orders/:id", authMiddleware, controller.getOnlineOrder);

export default router;
