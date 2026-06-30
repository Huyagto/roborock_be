import * as service from "@/modules/workbench/service/workbench.service.js";
import success from "@/shared/responses/success.js";

const ok = (res, message, data) => success(res, 200, message, data);
const created = (res, message, data) => success(res, 201, message, data);

async function getOverview(req, res, next) {
  try {
    return ok(res, "Workbench overview retrieved successfully", await service.getOverview(req.user.id));
  } catch (error) {
    next(error);
  }
}

async function listBranches(req, res, next) {
  try {
    return ok(res, "Branches retrieved successfully", await service.listBranches(req.user.id));
  } catch (error) {
    next(error);
  }
}

async function listWarehouses(req, res, next) {
  try {
    return ok(res, "Warehouses retrieved successfully", await service.listWarehouses(req.user.id));
  } catch (error) {
    next(error);
  }
}

async function listInventory(req, res, next) {
  try {
    return ok(res, "Inventory retrieved successfully", await service.listInventory(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function listTransfers(req, res, next) {
  try {
    return ok(res, "Transfers retrieved successfully", await service.listTransfers(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function createTransfer(req, res, next) {
  try {
    return created(res, "Transfer created successfully", await service.createTransferRequest(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function updateTransferStatus(req, res, next) {
  try {
    return ok(
      res,
      "Transfer status updated successfully",
      await service.updateTransferStatus(req.user.id, req.params.id, req.validated),
    );
  } catch (error) {
    next(error);
  }
}

async function listImportReceipts(req, res, next) {
  try {
    return ok(res, "Import receipts retrieved successfully", await service.listImportReceipts(req.user.id));
  } catch (error) {
    next(error);
  }
}

async function createImportReceipt(req, res, next) {
  try {
    return created(res, "Import receipt created successfully", await service.createImportReceipt(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function listStocktakings(req, res, next) {
  try {
    return ok(res, "Stocktakings retrieved successfully", await service.listStocktakings(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function createStocktaking(req, res, next) {
  try {
    return created(res, "Stocktaking created successfully", await service.createStocktaking(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function listFaultyProducts(req, res, next) {
  try {
    return ok(res, "Faulty products retrieved successfully", await service.listFaultyProducts(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function createFaultyProduct(req, res, next) {
  try {
    return created(res, "Faulty product created successfully", await service.createFaultyProduct(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function updateFaultyStatus(req, res, next) {
  try {
    return ok(
      res,
      "Faulty product status updated successfully",
      await service.updateFaultyProductStatus(req.user.id, req.params.id, req.validated),
    );
  } catch (error) {
    next(error);
  }
}

async function listShifts(req, res, next) {
  try {
    return ok(res, "Shifts retrieved successfully", await service.listShifts(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function openShift(req, res, next) {
  try {
    return created(res, "Shift opened successfully", await service.openShift(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function closeShift(req, res, next) {
  try {
    return ok(res, "Shift closed successfully", await service.closeShift(req.user.id, req.params.id));
  } catch (error) {
    next(error);
  }
}

async function listPosOrders(req, res, next) {
  try {
    return ok(res, "POS orders retrieved successfully", await service.listPosOrders(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function createPosSale(req, res, next) {
  try {
    return created(res, "POS sale created successfully", await service.createPosSale(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function updatePosOrderStatus(req, res, next) {
  try {
    return ok(
      res,
      "POS order status updated successfully",
      await service.updatePosOrderStatus(req.user.id, req.params.id, req.validated),
    );
  } catch (error) {
    next(error);
  }
}

async function listWarehousePickRequests(req, res, next) {
  try {
    return ok(res, "Warehouse pick requests retrieved successfully", await service.listWarehousePickRequests(req.user.id));
  } catch (error) {
    next(error);
  }
}

async function completeWarehousePickRequest(req, res, next) {
  try {
    return ok(
      res,
      "Warehouse pick request completed successfully",
      await service.completeWarehousePickRequest(req.user.id, req.params.type, req.params.id),
    );
  } catch (error) {
    next(error);
  }
}

async function listOnlineOrders(req, res, next) {
  try {
    return ok(res, "Online orders retrieved successfully", await service.listOnlineOrders(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function updateOnlineOrderStatus(req, res, next) {
  try {
    return ok(
      res,
      "Online order status updated successfully",
      await service.updateOnlineOrderStatus(req.user.id, req.params.id, req.validated),
    );
  } catch (error) {
    next(error);
  }
}

async function listCustomers(req, res, next) {
  try {
    return ok(res, "Customers retrieved successfully", await service.listCustomers(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function listCustomerTickets(req, res, next) {
  try {
    return ok(res, "Customer tickets retrieved successfully", await service.listCustomerTickets(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function createCustomerTicket(req, res, next) {
  try {
    return created(res, "Customer ticket created successfully", await service.createCustomerTicket(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function updateCustomerTicketStatus(req, res, next) {
  try {
    return ok(
      res,
      "Customer ticket status updated successfully",
      await service.updateCustomerTicketStatus(req.user.id, req.params.id, req.validated),
    );
  } catch (error) {
    next(error);
  }
}

async function listProcurementRequests(req, res, next) {
  try {
    return ok(res, "Procurement requests retrieved successfully", await service.listProcurementRequests(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function createProcurementRequest(req, res, next) {
  try {
    return created(res, "Procurement request created successfully", await service.createProcurementRequest(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function updateProcurementRequestStatus(req, res, next) {
  try {
    return ok(
      res,
      "Procurement request status updated successfully",
      await service.updateProcurementRequestStatus(req.user.id, req.params.id, req.validated),
    );
  } catch (error) {
    next(error);
  }
}

async function listNotifications(req, res, next) {
  try {
    return ok(res, "Notifications retrieved successfully", await service.listNotifications(req.user.id, req.query));
  } catch (error) {
    next(error);
  }
}

async function markNotificationRead(req, res, next) {
  try {
    return ok(res, "Notification marked as read", await service.markNotificationRead(req.user.id, req.params.id));
  } catch (error) {
    next(error);
  }
}

async function getBdoSummary(req, res, next) {
  try {
    return ok(res, "Business development summary retrieved successfully", await service.getBdoSummary(req.user.id));
  } catch (error) {
    next(error);
  }
}

export {
  closeShift,
  createCustomerTicket,
  createFaultyProduct,
  createImportReceipt,
  createPosSale,
  createProcurementRequest,
  createStocktaking,
  createTransfer,
  completeWarehousePickRequest,
  getBdoSummary,
  getOverview,
  listCustomers,
  listCustomerTickets,
  listBranches,
  listFaultyProducts,
  listImportReceipts,
  listInventory,
  listNotifications,
  listOnlineOrders,
  listPosOrders,
  listProcurementRequests,
  listShifts,
  listStocktakings,
  listTransfers,
  listWarehouses,
  listWarehousePickRequests,
  openShift,
  markNotificationRead,
  updateCustomerTicketStatus,
  updateOnlineOrderStatus,
  updateFaultyStatus,
  updatePosOrderStatus,
  updateProcurementRequestStatus,
  updateTransferStatus,
};
