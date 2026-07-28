import * as service from "@/modules/workbench/service/workbench.service.js";
import { created, ok } from "./workbench.controller.helpers.js";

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

export {
  actOnInventoryAllocation,
  assignTransferReceiver,
  createFaultyProduct,
  createStocktaking,
  createTransfer,
  escalateFaultyProductToBod,
  getTransferDetail,
  listFaultyProducts,
  listImportReceipts,
  listInventoryAllocations,
  listStocktakings,
  listTransferReceiverOptions,
  listTransfers,
  resolveTransferDiscrepancy,
  updateFaultyStatus,
  updateStocktakingStatus,
  updateTransferStatus,
};
