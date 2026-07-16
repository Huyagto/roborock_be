import * as service from "@/modules/client/service/client.service.js";
import success from "@/shared/responses/success.js";

function setPublicCacheHeaders(res, maxAgeSeconds = 60) {
  res.set("Cache-Control", `public, max-age=${maxAgeSeconds}, stale-while-revalidate=${maxAgeSeconds * 2}`);
}

async function listProducts(req, res, next) {
  try {
    setPublicCacheHeaders(res);
    return success(res, 200, "Client products retrieved successfully", await service.listProducts(req.validated));
  } catch (err) {
    next(err);
  }
}

async function listCategories(req, res, next) {
  try {
    setPublicCacheHeaders(res);
    return success(res, 200, "Client categories retrieved successfully", await service.listCategories(req.validated));
  } catch (err) {
    next(err);
  }
}

async function listBranches(req, res, next) {
  try {
    setPublicCacheHeaders(res, 30);
    return success(res, 200, "Client branches retrieved successfully", await service.listBranches(req.query));
  } catch (err) {
    next(err);
  }
}

async function getCategoryBySlug(req, res, next) {
  try {
    setPublicCacheHeaders(res);
    return success(res, 200, "Client category retrieved successfully", await service.getCategoryBySlug(req.params.slug));
  } catch (err) {
    next(err);
  }
}

async function getProductBySlug(req, res, next) {
  try {
    setPublicCacheHeaders(res);
    return success(res, 200, "Client product retrieved successfully", await service.getProductBySlug(req.params.slug));
  } catch (err) {
    next(err);
  }
}

async function listBanners(req, res, next) {
  try {
    setPublicCacheHeaders(res);
    return success(res, 200, "Client banners retrieved successfully", await service.listBanners(req.validated));
  } catch (err) {
    next(err);
  }
}

async function listVideos(req, res, next) {
  try {
    setPublicCacheHeaders(res);
    return success(res, 200, "Client videos retrieved successfully", await service.listVideos(req.validated));
  } catch (err) {
    next(err);
  }
}

async function listPageSections(req, res, next) {
  try {
    setPublicCacheHeaders(res);
    return success(res, 200, "Client page sections retrieved successfully", await service.listPageSections(req.validated));
  } catch (err) {
    next(err);
  }
}

async function getPageSection(req, res, next) {
  try {
    setPublicCacheHeaders(res);
    return success(res, 200, "Client page section retrieved successfully", await service.getPageSection(req.params.key));
  } catch (err) {
    next(err);
  }
}

async function createOnlineOrder(req, res, next) {
  try {
    return success(res, 201, "Online order created successfully", await service.createOnlineOrder(req.user.id, req.validated));
  } catch (err) {
    next(err);
  }
}

async function getOnlineOrder(req, res, next) {
  try {
    return success(res, 200, "Online order retrieved successfully", await service.getOnlineOrder(req.user.id, req.params.id));
  } catch (err) {
    next(err);
  }
}

async function listNotifications(req, res, next) {
  try {
    return success(res, 200, "Notifications retrieved successfully", await service.listNotifications(req.user.id, req.query));
  } catch (err) {
    next(err);
  }
}

async function markNotificationRead(req, res, next) {
  try {
    return success(res, 200, "Notification marked as read", await service.markNotificationRead(req.user.id, req.params.id));
  } catch (err) {
    next(err);
  }
}

async function updateNotificationStatus(req, res, next) {
  try {
    return success(res, 200, "Notification updated successfully", await service.updateNotificationStatus(req.user.id, req.params.id, req.validated.isRead));
  } catch (err) {
    next(err);
  }
}

async function markAllNotificationsRead(req, res, next) {
  try {
    return success(res, 200, "Notifications marked as read", await service.markAllNotificationsRead(req.user.id));
  } catch (err) {
    next(err);
  }
}

async function createCustomerTicket(req, res, next) {
  try {
    return success(res, 201, "Customer ticket created successfully", await service.createCustomerTicket(req.user.id, req.validated));
  } catch (err) {
    next(err);
  }
}

async function analyzeSupportAssistant(req, res, next) {
  try {
    return success(res, 200, "Support assistant analyzed successfully", await service.analyzeSupportAssistant(req.user.id, req.validated));
  } catch (err) {
    next(err);
  }
}

async function createCustomerTicketWithAssistant(req, res, next) {
  try {
    return success(
      res,
      201,
      "Customer ticket created with assistant successfully",
      await service.createCustomerTicketWithAssistant(req.user.id, req.validated),
    );
  } catch (err) {
    next(err);
  }
}

async function listCustomerTickets(req, res, next) {
  try {
    return success(res, 200, "Customer tickets retrieved successfully", await service.listCustomerTickets(req.user.id, req.validated));
  } catch (err) {
    next(err);
  }
}

async function getCustomerTicketDetail(req, res, next) {
  try {
    return success(res, 200, "Customer ticket retrieved successfully", await service.getCustomerTicketDetail(req.user.id, req.params.reference));
  } catch (err) {
    next(err);
  }
}

async function listCustomerTicketAttachments(req, res, next) {
  try {
    return success(
      res,
      200,
      "Customer ticket attachments retrieved successfully",
      await service.listCustomerTicketAttachments(req.user.id, req.params.id),
    );
  } catch (err) {
    next(err);
  }
}

async function uploadCustomerTicketAttachments(req, res, next) {
  try {
    return success(
      res,
      201,
      "Customer ticket attachments uploaded successfully",
      await service.uploadCustomerTicketAttachments(req.user.id, req.params.id, req.files),
    );
  } catch (err) {
    next(err);
  }
}

async function listOnlineOrders(req, res, next) {
  try {
    return success(
      res,
      200,
      "Online orders retrieved successfully",
      await service.listOnlineOrders(req.user.id, req.validated)
    );
  } catch (err) {
    next(err);
  }
}

export {
  listOnlineOrders,
  listCategories,
  listBranches,
  createOnlineOrder,
  getOnlineOrder,
  listNotifications,
  markNotificationRead,
  updateNotificationStatus,
  markAllNotificationsRead,
  createCustomerTicket,
  analyzeSupportAssistant,
  createCustomerTicketWithAssistant,
  listCustomerTickets,
  getCustomerTicketDetail,
  listCustomerTicketAttachments,
  uploadCustomerTicketAttachments,
  getCategoryBySlug,
  listProducts,
  getProductBySlug,
  listBanners,
  listVideos,
  listPageSections,
  getPageSection,
};
