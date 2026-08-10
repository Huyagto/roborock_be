export {
  get,
  getSelf,
  list,
  listSelf,
  listWarrantyItems,
} from "./after-sales-query.service.js";
export {
  action,
  addEvidence,
  create,
  createSelf,
  refund,
} from "./after-sales-creation.service.js";
export {
  createWalkInRepair,
  listTechnicalCustomerDevices,
  listWalkInCustomerOrders,
  lookupWalkInCustomer,
} from "./after-sales-walk-in.service.js";
export {
  approveWarrantyReplacement,
  confirmWarrantyHandover,
  createReplacement,
  dispatchWarrantySupplier,
  issueWarrantyReplacement,
  listWarrantyReplacementSerials,
  receiveWarrantyProduct,
  startWarrantyInspection,
  submitWarrantyInspection,
  supplierConsent,
  uploadEvidenceImage,
} from "./after-sales-warranty.service.js";
export {
  decideExternalRepair,
  deliverExternalRepair,
  handoverExternalRepairToWarehouse,
  receiveExternalRepairAtWarehouse,
  requestExternalRepair,
  returnExternalRepair,
  sendExternalRepair,
} from "./after-sales-external-repair.service.js";
export { getProductSerialHistory } from "./product-serial-query.service.js";
