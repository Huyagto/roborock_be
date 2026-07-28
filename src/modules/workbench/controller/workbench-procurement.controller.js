import * as service from "@/modules/workbench/service/workbench.service.js";
import { created, ok } from "./workbench.controller.helpers.js";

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

export {
  createProcurementRequest,
  getProcurementRequestDetail,
  listProcurementRequests,
  listStocktakingDiscrepancies,
  reportStocktakingDiscrepancy,
  reviewStocktakingDiscrepancy,
};
