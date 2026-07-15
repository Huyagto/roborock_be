const TRANSITIONS_BY_ROLE = {
  TECHNICAL_STAFF: {
    PENDING: new Set(["REPAIRING", "WARRANTY"]),
    REPAIRING: new Set(["WARRANTY", "RESOLVED"]),
  },
  STORE_SUPERVISOR: {
    PENDING: new Set(["REPAIRING", "WARRANTY", "DISPOSAL"]),
    REPAIRING: new Set(["WARRANTY", "RESOLVED", "DISPOSAL"]),
  },
  WAREHOUSE_STAFF: {
    PENDING: new Set(["WARRANTY"]),
  },
  BOD: {
    PENDING: new Set(["REPAIRING", "WARRANTY", "DISPOSAL"]),
    REPAIRING: new Set(["WARRANTY", "RESOLVED", "DISPOSAL"]),
    WARRANTY: new Set(["REPAIRING", "RESOLVED", "DISPOSAL"]),
    DISPOSAL: new Set(["DESTROYED"]),
  },
};

export function canTransitionFaultyProduct({ roleName, fromStatus, toStatus }) {
  const from = String(fromStatus || "").toUpperCase();
  const to = String(toStatus || "").toUpperCase();
  if (from === to) return true;
  return TRANSITIONS_BY_ROLE[roleName]?.[from]?.has(to) || false;
}

export function assertFaultyProductTransition(input) {
  if (canTransitionFaultyProduct(input)) return;
  throw {
    status: 409,
    code: "INVALID_STATUS_TRANSITION",
    message: `Cannot change faulty product from ${input.fromStatus} to ${input.toStatus}`,
  };
}
