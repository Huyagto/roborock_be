import { ROLES } from "@/shared/constants/roles.js";

const REPLACEMENT_INVENTORY_MOVEMENTS = Object.freeze(["CUSTOMER_RETURN_RECEIPT", "WARRANTY_REPLACEMENT_OUT"]);

function shouldCreateWarehouseReplacementTask(event) {
  return event === "SUPERVISOR_APPROVED";
}

function assertSupervisorReplacementDecision(current, role) {
  if (role !== ROLES.STORE_SUPERVISOR) throw { status: 403, code: "WARRANTY_APPROVAL_ROLE_DENIED", message: "Only the branch supervisor can decide a warranty replacement" };
  if (current.status !== "WAITING_REPLACEMENT_APPROVAL") throw { status: 409, code: "REPLACEMENT_NOT_WAITING_APPROVAL", message: "Case is not waiting for replacement approval" };
  if (current.inspectionResult !== "WARRANTY_ELIGIBLE" || !current.inspectedAt || !current.productId) throw { status: 409, code: "REPLACEMENT_INSPECTION_INCOMPLETE", message: "Technical inspection evidence is incomplete" };
}

function assertWarehouseReplacementIssue(current) {
  if (current.status === "COMPLETED" && current.resolutionType === "REPLACEMENT") return { retry: true };
  if (current.status !== "REPLACEMENT_APPROVED" || !current.approvedBy || !current.approvedAt) throw { status: 409, code: "REPLACEMENT_NOT_APPROVED", message: "Replacement is not approved by the branch supervisor" };
  return { retry: false };
}

function canWarehouseSeeReplacementTask(task) {
  if (!task?.afterSalesCaseId) return true;
  if (task.status !== "PENDING") return true;
  return task.afterSalesCase?.status === "REPLACEMENT_APPROVED" && Boolean(task.afterSalesCase.approvedBy) && Boolean(task.afterSalesCase.approvedAt);
}

export { REPLACEMENT_INVENTORY_MOVEMENTS, assertSupervisorReplacementDecision, assertWarehouseReplacementIssue, canWarehouseSeeReplacementTask, shouldCreateWarehouseReplacementTask };
