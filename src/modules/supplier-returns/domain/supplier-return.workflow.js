import { defineWorkflow } from "@/shared/domain/workflow.js";
export default defineWorkflow({
  submit: { to: "SUBMITTED_TO_OPS", from: ["DRAFT"], roles: ["WAREHOUSE_STAFF", "OPERATIONS_MANAGER"] },
  "ops-review": { to: "OPS_REVIEWING", from: ["SUBMITTED_TO_OPS"], roles: ["OPERATIONS_MANAGER"] },
  "submit-bod": { to: "WAITING_BOD_APPROVAL", from: ["OPS_REVIEWING"], roles: ["OPERATIONS_MANAGER"] },
  "bod-approve": { to: "BOD_APPROVED", from: ["WAITING_BOD_APPROVAL"], roles: ["BOD"] },
  "bod-reject": { to: "BOD_REJECTED", from: ["WAITING_BOD_APPROVAL"], roles: ["BOD"] },
  rma: { to: "WAITING_SUPPLIER_RMA", from: ["BOD_APPROVED"], roles: ["OPERATIONS_MANAGER", "BOD"] },
  pack: { to: "PACKED", from: ["BOD_APPROVED", "WAITING_SUPPLIER_RMA", "READY_TO_PACK"], roles: ["WAREHOUSE_STAFF"] },
  ship: { to: "SHIPPED", from: ["PACKED"], roles: ["WAREHOUSE_STAFF"] },
  received: { to: "SUPPLIER_RECEIVED", from: ["SHIPPED"], roles: ["OPERATIONS_MANAGER"] },
  settle: { to: "SETTLED", from: ["SUPPLIER_RECEIVED", "WAITING_SUPPLIER_RESOLUTION", "PARTIALLY_SETTLED"], roles: ["OPERATIONS_MANAGER", "BOD"] },
  "receive-replacement": { to: "SETTLED", from: ["WAITING_SUPPLIER_RESOLUTION", "PARTIALLY_SETTLED"], roles: ["WAREHOUSE_STAFF"] },
  complete: { to: "COMPLETED", from: ["SETTLED"], roles: ["OPERATIONS_MANAGER", "BOD"] },
});
