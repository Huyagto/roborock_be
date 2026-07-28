import * as service from "@/modules/reporting/service/reporting-operations.service.js";
import { normalizeWorkbenchResponseData } from "@/shared/responses/normalize-operational-response.js";
import success from "@/shared/responses/success.js";

function ok(res, message, data) {
  return success(res, 200, message, normalizeWorkbenchResponseData(data));
}

async function getStaffSalesReport(req, res, next) {
  try {
    return ok(
      res,
      "Staff sales report retrieved successfully",
      await service.getStaffSalesReport(req.user.id, req.validated),
    );
  } catch (error) {
    next(error);
  }
}

async function getBranchPerformanceReport(req, res, next) {
  try {
    return ok(
      res,
      "Branch performance report retrieved successfully",
      await service.getBranchPerformanceReport(req.user.id, req.validated),
    );
  } catch (error) {
    next(error);
  }
}

async function getSlowMovingInventoryReport(req, res, next) {
  try {
    return ok(
      res,
      "Slow moving inventory report retrieved successfully",
      await service.getSlowMovingInventoryReport(req.user.id, req.validated),
    );
  } catch (error) {
    next(error);
  }
}

async function getFaultyProductAnalytics(req, res, next) {
  try {
    return ok(
      res,
      "Faulty product analytics retrieved successfully",
      await service.getFaultyProductAnalytics(req.user.id),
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
      await service.listFaultyProductDecisionHistory(
        req.user.id,
        req.validated,
      ),
    );
  } catch (error) {
    next(error);
  }
}

async function getBodSummary(req, res, next) {
  try {
    return ok(
      res,
      "BOD summary retrieved successfully",
      await service.getBodSummary(req.user.id),
    );
  } catch (error) {
    next(error);
  }
}

async function sendBranchReport(req, res, next) {
  try {
    return ok(
      res,
      "Branch report sent successfully",
      await service.sendBranchReport(req.user.id, req.validated),
    );
  } catch (error) {
    next(error);
  }
}

export {
  getBodSummary,
  getBranchPerformanceReport,
  getFaultyProductAnalytics,
  getSlowMovingInventoryReport,
  getStaffSalesReport,
  listFaultyProductDecisionHistory,
  sendBranchReport,
};
