import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";
import {
  PAYABLE_ORDER_STATUSES,
  assertRequestedAmount,
  isBackofficeRole,
  normalizeRequestedOrderId,
} from "./payment.shared.js";

async function authorizeOrderPayment(user, { orderId, amount, description }) {
  if (!user?.id || !user?.role) {
    throw { status: 401, code: "UNAUTHORIZED", message: "Unauthorized" };
  }

  const { numericId, orderCode } = normalizeRequestedOrderId(orderId);
  if (!numericId && !orderCode) {
    throw {
      status: 400,
      code: "ORDER_REFERENCE_REQUIRED",
      message: "orderId is required",
    };
  }

  const order = await prisma.order.findFirst({
    where: {
      OR: [
        ...(numericId ? [{ id: numericId }] : []),
        ...(orderCode ? [{ code: orderCode }] : []),
      ],
    },
    select: {
      id: true,
      code: true,
      customerId: true,
      totalAmount: true,
      status: true,
      payments: { select: { status: true } },
    },
  });

  if (!order) {
    throw { status: 404, code: "ORDER_NOT_FOUND", message: "Order not found" };
  }

  if (!PAYABLE_ORDER_STATUSES.has(String(order.status))) {
    throw {
      status: 400,
      code: "ORDER_NOT_PAYABLE",
      message: "Order is not payable in its current status",
      details: { status: order.status },
    };
  }

  if (order.payments.some((payment) => ["SUCCEEDED", "PARTIALLY_REFUNDED", "REFUNDED"].includes(payment.status))) {
    throw {
      status: 409,
      code: "ORDER_ALREADY_PAID",
      message: "Order already has a successful payment",
    };
  }

  if (user.role === ROLES.CUSTOMER && Number(order.customerId) !== Number(user.id)) {
    throw {
      status: 403,
      code: "PERMISSION_DENIED",
      message: "You can only create payments for your own orders",
    };
  }

  if (user.role !== ROLES.CUSTOMER && !isBackofficeRole(user.role)) {
    throw {
      status: 403,
      code: "PERMISSION_DENIED",
      message: "Your role is not allowed to create order payments",
    };
  }

  return {
    orderId: order.code,
    orderReferenceId: order.id,
    amount: assertRequestedAmount(order, amount),
    description,
  };
}

export { authorizeOrderPayment };
