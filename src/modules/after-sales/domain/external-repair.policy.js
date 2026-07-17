import { ROLES } from "@/shared/constants/roles.js";

const EXTERNAL_REPAIR_DECISIONS = Object.freeze({
  supervisor: { role: ROLES.STORE_SUPERVISOR, statuses: ["WAITING_SUPERVISOR_REPAIR_APPROVAL", "SUPERVISOR_REPAIR_REVIEW_REQUIRED"], approvedStatus: "WAITING_OPERATIONS_REPAIR_APPROVAL", rejectedStatus: "TECHNICAL_REPAIR_REVIEW_REQUIRED", prefix: "supervisor", nextRole: ROLES.OPERATIONS_MANAGER, rejectRole: ROLES.TECHNICAL_STAFF, nextUrl: "/admin/operations?section=faultyOps" },
  operations: { role: ROLES.OPERATIONS_MANAGER, statuses: ["WAITING_OPERATIONS_REPAIR_APPROVAL", "OPERATIONS_REPAIR_REVIEW_REQUIRED"], approvedStatus: "WAITING_BOD_REPAIR_APPROVAL", rejectedStatus: "SUPERVISOR_REPAIR_REVIEW_REQUIRED", prefix: "operations", nextRole: ROLES.BOD, rejectRole: ROLES.STORE_SUPERVISOR, nextUrl: "/admin/bod?section=bodFaulty" },
  bod: { role: ROLES.BOD, statuses: ["WAITING_BOD_REPAIR_APPROVAL"], approvedStatus: "WAITING_TECH_HANDOVER_TO_WAREHOUSE", rejectedStatus: "OPERATIONS_REPAIR_REVIEW_REQUIRED", prefix: "bod", nextRole: ROLES.TECHNICAL_STAFF, rejectRole: ROLES.OPERATIONS_MANAGER, nextUrl: "/staff/tech-staff?section=quality" },
});

const EXTERNAL_REPAIR_VISIBLE_STATUSES = Object.freeze({
  [ROLES.STORE_SUPERVISOR]: ["WAITING_SUPERVISOR_REPAIR_APPROVAL", "SUPERVISOR_REPAIR_REVIEW_REQUIRED"],
  [ROLES.OPERATIONS_MANAGER]: ["WAITING_OPERATIONS_REPAIR_APPROVAL", "OPERATIONS_REPAIR_REVIEW_REQUIRED"],
  [ROLES.BOD]: ["WAITING_BOD_REPAIR_APPROVAL"],
  [ROLES.WAREHOUSE_STAFF]: ["WAITING_WAREHOUSE_EXTERNAL_RECEIPT", "WAITING_WAREHOUSE_EXTERNAL_SEND"],
});

const EXTERNAL_REPAIR_DATA_MODELS = Object.freeze(["AfterSalesCase", "ExternalRepairRecord", "AfterSalesHistory", "AuditLog", "Notification"]);

function getExternalRepairDecisionConfig(stage) {
  const config = EXTERNAL_REPAIR_DECISIONS[stage];
  if (!config) throw { status: 400, code: "EXTERNAL_REPAIR_STAGE_INVALID", message: "Invalid external repair decision stage" };
  return config;
}

function resolveExternalRepairDecision({ stage, role, status, approved }) {
  const config = getExternalRepairDecisionConfig(stage);
  if (role !== config.role) throw { status: 403, code: "EXTERNAL_REPAIR_ROLE_DENIED", message: "Role cannot decide this external repair stage" };
  if (!config.statuses.includes(status)) throw { status: 409, code: "EXTERNAL_REPAIR_STATUS_INVALID", message: `External repair is not waiting for ${stage} decision` };
  return approved ? config.approvedStatus : config.rejectedStatus;
}

function resolveWarehouseExternalRepairAction(action, current) {
  const rules = {
    send: { from: ["WAITING_WAREHOUSE_EXTERNAL_RECEIPT", "WAITING_WAREHOUSE_EXTERNAL_SEND"], to: "WAITING_EXTERNAL_REPAIR", completedField: "sentExternalAt" },
    return: { from: "WAITING_EXTERNAL_REPAIR", to: "WAITING_CUSTOMER_PICKUP", completedField: "returnedFromExternalAt" },
    deliver: { from: "WAITING_CUSTOMER_PICKUP", to: "COMPLETED", completedField: "deliveredToCustomerAt" },
  };
  const rule = rules[action];
  if (!rule) throw { status: 400, code: "EXTERNAL_REPAIR_ACTION_INVALID", message: "Invalid warehouse external repair action" };
  if (current.status === rule.to && current.externalRepair?.[rule.completedField]) return { retry: true, nextStatus: rule.to };
  const allowedStatuses = Array.isArray(rule.from) ? rule.from : [rule.from];
  if (!allowedStatuses.includes(current.status) || current.externalRepair?.[rule.completedField]) throw { status: 409, code: "EXTERNAL_REPAIR_STATUS_INVALID", message: `Cannot ${action} external repair from current status` };
  return { retry: false, nextStatus: rule.to };
}

function resolveExternalRepairCustodyAction(action, current) {
  const rules = {
    technicalHandover: { role: ROLES.TECHNICAL_STAFF, from: ["WAITING_TECH_HANDOVER_TO_WAREHOUSE"], to: "WAITING_WAREHOUSE_EXTERNAL_SEND", completedField: "technicalHandedOverAt" },
    warehouseReceive: { role: ROLES.WAREHOUSE_STAFF, from: ["WAITING_WAREHOUSE_EXTERNAL_RECEIPT"], to: "WAITING_WAREHOUSE_EXTERNAL_SEND", completedField: "warehouseReceivedAt" },
  };
  const rule = rules[action];
  if (!rule) throw { status: 400, code: "EXTERNAL_REPAIR_CUSTODY_ACTION_INVALID", message: "Invalid external repair custody action" };
  if (current.status === rule.to && current.externalRepair?.[rule.completedField]) return { ...rule, retry: true };
  if (!rule.from.includes(current.status) || current.externalRepair?.[rule.completedField]) throw { status: 409, code: "EXTERNAL_REPAIR_CUSTODY_STATUS_INVALID", message: `Cannot perform ${action} from current status` };
  return { ...rule, retry: false };
}

export { EXTERNAL_REPAIR_DATA_MODELS, EXTERNAL_REPAIR_VISIBLE_STATUSES, getExternalRepairDecisionConfig, resolveExternalRepairCustodyAction, resolveExternalRepairDecision, resolveWarehouseExternalRepairAction };
