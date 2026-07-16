import success from "@/shared/responses/success.js";
import * as service from "../service/after-sales.service.js";

const wrap = (message, handler, statusCode = 200) => async (req, res, next) => {
  try {
    return success(res, statusCode, message, await handler(req));
  } catch (error) {
    return next(error);
  }
};

export const list = wrap("Cases retrieved", (req) => service.list(req.user.id, req.validated));
export const get = wrap("Case retrieved", (req) => service.get(req.user.id, req.params.id));
export const create = wrap("Case created", (req) => service.create(req.user.id, req.validated), 201);
export const action = wrap("Case updated", (req) => service.action(req.user.id, req.params.id, req.params.action, req.validated));
export const refund = wrap("Refund completed", (req) => service.refund(req.user.id, req.params.id, req.validated, req.get("Idempotency-Key")));
export const addEvidence = wrap("Evidence added", (req) => service.addEvidence(req.user.id, req.params.id, req.validated), 201);
export const uploadEvidenceImage = wrap("Evidence image uploaded", (req) => service.uploadEvidenceImage(req.user.id, req.params.id, req.file), 201);
export const createReplacement = wrap("Replacement order created", (req) => service.createReplacement(req.user.id, req.params.id, req.validated), 201);
export const listSelf = wrap("My cases retrieved", (req) => service.listSelf(req.user.id, req.validated));
export const listWarrantyItems = wrap("My warranty items retrieved", (req) => service.listWarrantyItems(req.user.id));
export const getSelf = wrap("My case retrieved", (req) => service.getSelf(req.user.id, req.params.id));
export const createSelf = wrap("After-sales request submitted", (req) => service.createSelf(req.user.id, req.validated), 201);
export const addSelfEvidence = wrap("Evidence added", (req) => service.addSelfEvidence(req.user.id, req.params.id, req.validated), 201);
export const receiveWarrantyProduct = wrap("Warranty product received", (req) => service.receiveWarrantyProduct(req.user.id, req.params.id, req.validated));
export const startWarrantyInspection = wrap("Warranty inspection started", (req) => service.startWarrantyInspection(req.user.id, req.params.id));
export const submitWarrantyInspection = wrap("Warranty inspection submitted", (req) => service.submitWarrantyInspection(req.user.id, req.params.id, req.validated));
export const approveWarrantyReplacement = wrap("Warranty replacement decision recorded", (req) => service.approveWarrantyReplacement(req.user.id, req.params.id, req.validated));
export const supplierConsent = wrap("Supplier consent recorded", (req) => service.supplierConsent(req.user.id, req.params.id, req.validated));
export const issueWarrantyReplacement = wrap("Warranty replacement issued", (req) => service.issueWarrantyReplacement(req.user.id, req.params.id, req.validated));
export const dispatchWarrantySupplier = wrap("Product dispatched to supplier", (req) => service.dispatchWarrantySupplier(req.user.id, req.params.id, req.validated));
export const confirmWarrantyHandover = wrap("Warranty handover confirmed", (req) => service.confirmWarrantyHandover(req.user.id, req.params.id));
export const requestExternalRepair = wrap("External repair requested", (req) => service.requestExternalRepair(req.user.id, req.params.id, req.validated));
export const decideExternalRepair = (stage) => wrap("External repair decision recorded", (req) => service.decideExternalRepair(req.user.id, req.params.id, req.validated, stage));
export const sendExternalRepair = wrap("Robot sent to external repair", (req) => service.sendExternalRepair(req.user.id, req.params.id, req.validated));
export const returnExternalRepair = wrap("Robot returned from external repair", (req) => service.returnExternalRepair(req.user.id, req.params.id, req.validated));
export const deliverExternalRepair = wrap("Robot delivered to customer", (req) => service.deliverExternalRepair(req.user.id, req.params.id, req.validated));
export const handoverExternalRepairToWarehouse = wrap("Robot handed over to warehouse", (req) => service.handoverExternalRepairToWarehouse(req.user.id, req.params.id, req.validated));
export const receiveExternalRepairAtWarehouse = wrap("Warehouse received robot from Technical", (req) => service.receiveExternalRepairAtWarehouse(req.user.id, req.params.id, req.validated));
export const lookupWalkInCustomer = wrap("Customer found", (req) => service.lookupWalkInCustomer(req.user.id, req.validated.q));
export const listWalkInCustomerOrders = wrap("Customer orders retrieved", (req) => service.listWalkInCustomerOrders(req.user.id, req.validated.customerId));
export const createWalkInRepair = wrap("Walk-in repair created", (req) => service.createWalkInRepair(req.user.id, req.validated), 201);
