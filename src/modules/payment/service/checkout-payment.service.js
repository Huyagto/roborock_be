import prisma from "@/config/prisma.js";
import { prepareOrder } from "@/modules/orders/service/orders-storefront-checkout.service.js";
import { createStorefrontOrderRecord } from "@/modules/orders/repository/orders-storefront.repository.js";
import { ordersCheckoutPorts } from "@/modules/orders/ports/orders-checkout.ports.js";
import { ROLES } from "@/shared/constants/roles.js";

function assertCustomer(user) {
  if (!user?.id || !user?.role) {
    throw { status: 401, code: "UNAUTHORIZED", message: "Unauthorized" };
  }
  if (user.role !== ROLES.CUSTOMER) {
    throw { status: 403, code: "PERMISSION_DENIED", message: "Only customers can start checkout payments" };
  }
}

async function authorizeCheckoutPayment(user, checkout, provider, description) {
  assertCustomer(user);
  const preparedOrder = await prepareOrder(user.id, checkout);
  const isCod = preparedOrder.paymentMethod === "COD";
  const expectedProvider = isCod
    ? preparedOrder.codDepositProvider
    : preparedOrder.paymentMethod;

  if (provider !== expectedProvider) {
    throw { status: 400, code: "PAYMENT_PROVIDER_MISMATCH", message: "Payment provider does not match checkout method" };
  }

  const purpose = isCod ? "COD_DEPOSIT" : "SALE";
  const amount = Math.round(Number(isCod ? preparedOrder.depositAmount : preparedOrder.totalAmount));
  if (!Number.isFinite(amount) || amount <= 0) {
    throw { status: 400, code: "INVALID_PAYMENT_AMOUNT", message: "Payment amount must be a positive number" };
  }

  return {
    customerId: Number(user.id),
    checkoutPayload: preparedOrder,
    amount,
    purpose,
    description,
  };
}

function normalizeAttempt(attempt) {
  return {
    id: attempt.id,
    status: attempt.status,
    provider: attempt.provider,
    purpose: attempt.purpose,
    amount: Number(attempt.amount),
    orderId: attempt.orderId,
    failureCode: attempt.failureCode,
    failureMessage: attempt.failureMessage,
  };
}

async function getCheckoutPaymentAttempt(user, attemptId) {
  assertCustomer(user);
  const attempt = await prisma.paymentAttempt.findUnique({
    where: { id: Number(attemptId) },
  });
  if (!attempt || Number(attempt.customerId) !== Number(user.id)) {
    throw { status: 404, code: "PAYMENT_ATTEMPT_NOT_FOUND", message: "Checkout payment attempt not found" };
  }
  return normalizeAttempt(attempt);
}

async function clearPurchasedCart(tx, customerId) {
  const carts = await tx.cart.findMany({
    where: { customerId: Number(customerId) },
    select: { id: true },
  });
  if (!carts.length) return;
  await tx.cartItem.deleteMany({
    where: { cartId: { in: carts.map((cart) => cart.id) } },
  });
}

async function createOrderFromCheckoutAttempt(tx, attempt, { providerReference, providerTransaction, completedAt }) {
  if (!attempt.checkoutPayload || !attempt.customerId) {
    throw { status: 409, code: "CHECKOUT_PAYMENT_DATA_MISSING", message: "Checkout payment data is missing" };
  }

  const checkoutPayload = attempt.checkoutPayload;
  const order = await createStorefrontOrderRecord(
    tx,
    checkoutPayload,
    {
      status: "PENDING_CONFIRMATION",
      depositStatus: checkoutPayload.paymentMethod === "COD" ? "PAID" : "NOT_REQUIRED",
      createPendingCodPayment: false,
    },
  );
  const payment = await tx.payment.create({
    data: {
      orderId: order.id,
      method: attempt.provider,
      purpose: attempt.purpose,
      amount: Number(attempt.amount),
      status: "SUCCEEDED",
      transactionCode: String(providerTransaction || providerReference).slice(0, 100),
      paidAt: completedAt,
    },
  });

  await ordersCheckoutPorts.notifyStaffAboutCreatedOrder({ db: tx, order });
  await clearPurchasedCart(tx, attempt.customerId);
  return { order, payment };
}

export {
  authorizeCheckoutPayment,
  createOrderFromCheckoutAttempt,
  getCheckoutPaymentAttempt,
  normalizeAttempt,
};
