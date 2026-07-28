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

export { assertRole, toNumber };
