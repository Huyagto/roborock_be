import { ROLES } from "@/shared/constants/roles.js";

function toNumber(value) {
  return value == null ? 0 : Number(value);
}

function roleNameOf(scope) {
  return scope?.user?.role?.name || scope?.roleName;
}

function getOnlineOrderBranchIds(scope) {
  return roleNameOf(scope) === ROLES.CUSTOMER_SERVICE_STAFF
    ? null
    : scope.branchIds;
}

function getCustomerTicketBranchIds(scope) {
  return roleNameOf(scope) === ROLES.CUSTOMER_SERVICE_STAFF
    ? null
    : scope.branchIds;
}

function assertRole(
  roleName,
  allowedRoles,
  message = "Role is not allowed for this workflow step",
) {
  if (!allowedRoles.includes(roleName)) {
    throw {
      status: 403,
      message,
      code: "PERMISSION_DENIED",
    };
  }
}

function assertStatusTransition(
  currentStatus,
  nextStatus,
  allowedTransitions,
  message = "Invalid workflow status transition",
) {
  const allowedNextStatuses =
    allowedTransitions[currentStatus] || [];
  if (!allowedNextStatuses.includes(nextStatus)) {
    throw {
      status: 400,
      message,
      code: "INVALID_WORKFLOW_TRANSITION",
    };
  }
}

function normalizeTicketTypeValue(type, subject) {
  const normalizedSubject = String(subject || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .trim()
    .toLowerCase();
  if (
    type === "ORDER_SUPPORT" &&
    /^doi tra\b/.test(normalizedSubject)
  ) {
    return "RETURN";
  }
  return type;
}

function normalizeTicket(ticket) {
  if (!ticket) return ticket;
  return {
    ...ticket,
    type: normalizeTicketTypeValue(ticket.type, ticket.subject),
  };
}

function filterTicketsForRole(roleName, tickets) {
  if (roleName === ROLES.CUSTOMER_SERVICE_STAFF) {
    return tickets.filter((ticket) =>
      ["GENERAL", "ORDER_SUPPORT", "FEEDBACK", "COMPLAINT"].includes(ticket.type),
    );
  }
  if (roleName === ROLES.TECHNICAL_STAFF) {
    return tickets.filter((ticket) =>
      ["RETURN", "WARRANTY"].includes(ticket.type));
  }
  return tickets;
}

export {
  assertRole,
  assertStatusTransition,
  filterTicketsForRole,
  getCustomerTicketBranchIds,
  getOnlineOrderBranchIds,
  normalizeTicket,
  toNumber,
};
