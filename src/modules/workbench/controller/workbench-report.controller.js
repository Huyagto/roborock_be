import * as service from "@/modules/workbench/service/workbench.service.js";
import { created, ok } from "./workbench.controller.helpers.js";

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

export {
  createProcurementInternalTransfer,
  exportPosOrderInvoice,
  getBranchPerformanceReport,
  getFaultyProductAnalytics,
  getPosOrderInvoice,
  getProcurementSourcingOptions,
  getSlowMovingInventoryReport,
  getStaffSalesReport,
  listFaultyProductDecisionHistory,
  listProcurementApprovalHistory,
  updateProcurementRequestStatus,
};
