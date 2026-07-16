import { defineWorkflow } from "@/shared/domain/workflow.js";
export default defineWorkflow({
  submit: { to: "WAITING_SUPERVISOR_APPROVAL", from: ["DRAFT"], roles: ["WAREHOUSE_STAFF"] },
  "supervisor-approve": { to: "SUBMITTED_TO_OPS", from: ["WAITING_SUPERVISOR_APPROVAL"], roles: ["STORE_SUPERVISOR"] },
  "supervisor-reject": { to: "SUPERVISOR_REJECTED", from: ["WAITING_SUPERVISOR_APPROVAL"], roles: ["STORE_SUPERVISOR"] },
  revise: { to: "DRAFT", from: ["SUPERVISOR_REJECTED", "OPS_REJECTED", "BOD_REJECTED"], roles: ["WAREHOUSE_STAFF"] },
  "ops-review": { to: "OPS_REVIEWING", from: ["SUBMITTED_TO_OPS"], roles: ["OPERATIONS_MANAGER"] },
  "ops-reject": { to: "OPS_REJECTED", from: ["OPS_REVIEWING"], roles: ["OPERATIONS_MANAGER"] },
  "submit-bod": { to: "WAITING_BOD_APPROVAL", from: ["OPS_REVIEWING"], roles: ["OPERATIONS_MANAGER"] },
  "bod-approve": { to: "BOD_APPROVED", from: ["WAITING_BOD_APPROVAL"], roles: ["BOD"] },
  "bod-reject": { to: "BOD_REJECTED", from: ["WAITING_BOD_APPROVAL"], roles: ["BOD"] },
  rma: { to: "WAITING_SUPPLIER_RMA", from: ["BOD_APPROVED"], roles: ["OPERATIONS_MANAGER"] },
  pack: { to: "PACKED", from: ["BOD_APPROVED", "WAITING_SUPPLIER_RMA", "READY_TO_PACK"], roles: ["WAREHOUSE_STAFF"] },
  ship: { to: "SHIPPED", from: ["PACKED"], roles: ["WAREHOUSE_STAFF"] },
  received: { to: "SUPPLIER_RECEIVED", from: ["SHIPPED"], roles: ["OPERATIONS_MANAGER"] },
  settle: { to: "SETTLED", from: ["SUPPLIER_RECEIVED", "WAITING_SUPPLIER_RESOLUTION", "PARTIALLY_SETTLED"], roles: ["OPERATIONS_MANAGER"] },
  "receive-replacement": { to: "SETTLED", from: ["WAITING_SUPPLIER_RESOLUTION", "PARTIALLY_SETTLED"], roles: ["WAREHOUSE_STAFF"] },
  complete: { to: "COMPLETED", from: ["SETTLED"], roles: ["OPERATIONS_MANAGER"] },
});
