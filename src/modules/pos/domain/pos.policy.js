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

function normalizePosOrderPayload(order) {
  return {
    ...order,
    totalAmount: toNumber(order.totalAmount),
    pricing: order.pricing
      ? {
          ...order.pricing,
          subtotal: toNumber(order.pricing.subtotal),
          discountValue: toNumber(order.pricing.discountValue),
          discountAmount: toNumber(order.pricing.discountAmount),
          totalAmount: toNumber(order.pricing.totalAmount),
        }
      : undefined,
    items: order.items.map((row) => ({
      ...row,
      price: toNumber(row.price),
    })),
    payments: (order.payments || []).map((payment) => ({
      ...payment,
      amount: toNumber(payment.amount),
    })),
  };
}

export {
  assertRole,
  assertStatusTransition,
  normalizePosOrderPayload,
  toNumber,
};
