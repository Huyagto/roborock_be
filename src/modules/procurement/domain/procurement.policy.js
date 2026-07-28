function toNumber(value) {
  return value == null ? 0 : Number(value);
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

export {
  assertRole,
  assertStatusTransition,
  toNumber,
};
