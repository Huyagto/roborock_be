import * as service from "@/modules/workbench/service/workbench.service.js";
import { normalizeWorkbenchResponseData } from "@/modules/workbench/controller/workbench.response-normalizer.js";
import success from "@/shared/responses/success.js";

const ok = (res, message, data) => success(res, 200, message, normalizeWorkbenchResponseData(data));
const created = (res, message, data) => success(res, 201, message, normalizeWorkbenchResponseData(data));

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

async function listInventoryHistory(req, res, next) {
  try {
    return ok(res, "Inventory history retrieved successfully", await service.listInventoryHistory(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function listLowStockAlerts(req, res, next) {
  try {
    return ok(res, "Low stock alerts retrieved successfully", await service.listLowStockAlerts(req.user.id, req.validated));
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

async function getTransferDetail(req, res, next) {
  try { return ok(res, "Transfer retrieved successfully", await service.getTransferDetail(req.user.id, req.params.id)); }
  catch (error) { next(error); }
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

async function listTransferReceiverOptions(req, res, next) {
  try {
    return ok(res, "Eligible receiving warehouse staff retrieved", await service.listTransferReceiverOptions(req.user.id, req.params.id));
  } catch (error) {
    next(error);
  }
}

async function assignTransferReceiver(req, res, next) {
  try {
    return ok(res, "Transfer receiver assigned", await service.assignTransferReceiver(req.user.id, req.params.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function resolveTransferDiscrepancy(req, res, next) {
  try {
    return ok(res, "Transfer discrepancy resolved successfully", await service.resolveTransferDiscrepancy(req.user.id, req.params.id, req.params.discrepancyId, req.validated));
  } catch (error) { next(error); }
}

async function listInventoryAllocations(req, res, next) {
  try { return ok(res, "Inventory allocations retrieved successfully", await service.listInventoryAllocations(req.user.id, req.query)); }
  catch (error) { next(error); }
}

async function actOnInventoryAllocation(req, res, next) {
  try { return ok(res, "Inventory allocation updated successfully", await service.actOnInventoryAllocation(req.user.id, req.params.id, req.validated)); }
  catch (error) { next(error); }
}

async function listImportReceipts(req, res, next) {
  try {
    return ok(res, "Import receipts retrieved successfully", await service.listImportReceipts(req.user.id));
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

async function updateStocktakingStatus(req, res, next) {
  try {
    return ok(
      res,
      "Stocktaking status updated successfully",
      await service.updateStocktakingStatus(req.user.id, req.params.id, req.validated),
    );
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

async function escalateFaultyProductToBod(req, res, next) {
  try {
    return ok(
      res,
      "Faulty product escalated to BOD successfully",
      await service.escalateFaultyProductToBod(req.user.id, req.validated),
    );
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

async function cancelPosOrder(req, res, next) {
  try {
    return ok(
      res,
      "POS order cancelled successfully",
      await service.cancelPosOrder(req.user.id, req.params.id, req.validated),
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

async function rejectWarehousePickRequest(req, res, next) {
  try {
    return ok(
      res,
      "Warehouse pick request rejected successfully",
      await service.rejectWarehousePickRequest(req.user.id, req.params.type, req.params.id, req.validated),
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

async function updateOnlineOrderDetails(req, res, next) {
  try {
    return ok(
      res,
      "Online order details updated successfully",
      await service.updateOnlineOrderDetails(req.user.id, req.params.id, req.validated),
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

async function createCustomer(req, res, next) {
  try {
    return created(res, "Customer created successfully", await service.createCustomer(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function updateCustomer(req, res, next) {
  try {
    return ok(res, "Customer updated successfully", await service.updateCustomer(req.user.id, req.params.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function getCustomerCareHistory(req, res, next) {
  try {
    return ok(res, "Customer care history retrieved successfully", await service.getCustomerCareHistory(req.user.id, req.params.id));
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

async function getProcurementRequestDetail(req, res, next) {
  try { return ok(res, "Procurement request retrieved successfully", await service.getProcurementRequestDetail(req.user.id, req.params.id)); }
  catch (error) { next(error); }
}

async function createProcurementRequest(req, res, next) {
  try {
    return created(res, "Procurement request created successfully", await service.createProcurementRequest(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function listStocktakingDiscrepancies(req, res, next) {
  try {
    return ok(res, "Stocktaking discrepancies retrieved successfully", await service.listStocktakingDiscrepancies(req.user.id));
  } catch (error) {
    next(error);
  }
}

async function reportStocktakingDiscrepancy(req, res, next) {
  try {
    return ok(
      res,
      "Stocktaking discrepancy reported successfully",
      await service.reportStocktakingDiscrepancy(req.user.id, req.params.id, req.validated),
    );
  } catch (error) {
    next(error);
  }
}

async function reviewStocktakingDiscrepancy(req, res, next) {
  try {
    return ok(
      res,
      "Stocktaking discrepancy reviewed successfully",
      await service.reviewStocktakingDiscrepancy(req.user.id, req.params.id, req.validated),
    );
  } catch (error) {
    next(error);
  }
}

async function getStaffSalesReport(req, res, next) {
  try {
    return ok(res, "Staff sales report retrieved successfully", await service.getStaffSalesReport(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function getBranchPerformanceReport(req, res, next) {
  try {
    return ok(res, "Branch performance report retrieved successfully", await service.getBranchPerformanceReport(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function getSlowMovingInventoryReport(req, res, next) {
  try {
    return ok(res, "Slow moving inventory report retrieved successfully", await service.getSlowMovingInventoryReport(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function getFaultyProductAnalytics(req, res, next) {
  try {
    return ok(res, "Faulty product analytics retrieved successfully", await service.getFaultyProductAnalytics(req.user.id));
  } catch (error) {
    next(error);
  }
}

async function listProcurementApprovalHistory(req, res, next) {
  try {
    return ok(
      res,
      "Procurement approval history retrieved successfully",
      await service.listProcurementApprovalHistory(req.user.id, req.validated),
    );
  } catch (error) {
    next(error);
  }
}

async function listFaultyProductDecisionHistory(req, res, next) {
  try {
    return ok(
      res,
      "Faulty product decision history retrieved successfully",
      await service.listFaultyProductDecisionHistory(req.user.id, req.validated),
    );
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

async function getProcurementSourcingOptions(req, res, next) {
  try {
    return ok(
      res,
      "Procurement sourcing options retrieved successfully",
      await service.getProcurementSourcingOptions(req.user.id, req.params.id),
    );
  } catch (error) {
    next(error);
  }
}

async function createProcurementInternalTransfer(req, res, next) {
  try {
    return created(
      res,
      "Internal transfer created from procurement request",
      await service.createProcurementInternalTransfer(req.user.id, req.params.id, req.validated),
    );
  } catch (error) {
    next(error);
  }
}

async function getPosOrderInvoice(req, res, next) {
  try {
    return ok(res, "POS order invoice retrieved successfully", await service.getPosOrderInvoice(req.user.id, req.params.id));
  } catch (error) {
    next(error);
  }
}

async function exportPosOrderInvoice(req, res, next) {
  try {
    const exported = await service.exportPosOrderInvoice(req.user.id, req.params.id, req.validated.format);
    res.setHeader("Content-Type", exported.mimeType);
    res.setHeader("Content-Disposition", `attachment; filename="${exported.fileName}"`);
    return res.send(exported.body);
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

async function markAllNotificationsRead(req, res, next) {
  try {
    return ok(res, "All notifications marked as read", await service.markAllNotificationsRead(req.user.id));
  } catch (error) {
    next(error);
  }
}

async function sendBranchReport(req, res, next) {
  try {
    return ok(res, "Branch report sent successfully", await service.sendBranchReport(req.user.id, req.validated));
  } catch (error) {
    next(error);
  }
}

async function getBodSummary(req, res, next) {
  try {
    return ok(res, "BOD summary retrieved successfully", await service.getBodSummary(req.user.id));
  } catch (error) {
    next(error);
  }
}

export {
  cancelPosOrder,
  createCustomer,
  createCustomerTicket,
  createFaultyProduct,
  createPosSale,
  createProcurementRequest,
  createStocktaking,
  createTransfer,
  completeWarehousePickRequest,
  rejectWarehousePickRequest,
  escalateFaultyProductToBod,
  getBranchPerformanceReport,
  getBodSummary,
  getCustomerCareHistory,
  getOverview,
  getProcurementSourcingOptions,
  getProcurementRequestDetail,
  getTransferDetail,
  createProcurementInternalTransfer,
  getFaultyProductAnalytics,
  listFaultyProductDecisionHistory,
  getPosOrderInvoice,
  exportPosOrderInvoice,
  getSlowMovingInventoryReport,
  getStaffSalesReport,
  listCustomers,
  listCustomerTickets,
  listBranches,
  listFaultyProducts,
  listImportReceipts,
  listInventoryAllocations,
  listInventory,
  listLowStockAlerts,
  listInventoryHistory,
  listNotifications,
  listOnlineOrders,
  listPosOrders,
  listProcurementApprovalHistory,
  listProcurementRequests,
  listStocktakingDiscrepancies,
  listStocktakings,
  listTransfers,
  listTransferReceiverOptions,
  listWarehouses,
  listWarehousePickRequests,
  reportStocktakingDiscrepancy,
  reviewStocktakingDiscrepancy,
  resolveTransferDiscrepancy,
  actOnInventoryAllocation,
  updateCustomer,
  markNotificationRead,
  markAllNotificationsRead,
  sendBranchReport,
  updateOnlineOrderDetails,
  updateCustomerTicketStatus,
  updateOnlineOrderStatus,
  updateFaultyStatus,
  updateStocktakingStatus,
  updatePosOrderStatus,
  updateProcurementRequestStatus,
  updateTransferStatus,
  assignTransferReceiver,
};
