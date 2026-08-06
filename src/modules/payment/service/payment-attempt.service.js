import prisma from "@/config/prisma.js";
import {
  DEFAULT_DESCRIPTION,
  PAYABLE_ORDER_STATUSES,
  TERMINAL_ATTEMPT_STATUSES,
  normalizeIdempotencyKey,
} from "./payment.shared.js";

async function beginPaymentAttempt({ provider, orderReferenceId, amount, purpose = "SALE", description, idempotencyKey }) {
  const key = normalizeIdempotencyKey(idempotencyKey, provider, orderReferenceId);
  const existing = await prisma.paymentAttempt.findUnique({ where: { idempotencyKey: key } });
  if (existing) {
    if (Number(existing.orderId) !== Number(orderReferenceId) || Number(existing.amount) !== Number(amount) || existing.provider !== provider || (existing.purpose || "SALE") !== purpose) {
      throw { status: 409, code: "IDEMPOTENCY_KEY_CONFLICT", message: "Idempotency key was already used for another payment" };
    }
    return { attempt: existing, reused: true };
  }

  try {
    return await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({
      where: { id: Number(orderReferenceId) },
      select: { status: true, payments: { select: { status: true, purpose: true } } },
    });
    if (!order || !PAYABLE_ORDER_STATUSES.has(String(order.status))) {
      throw { status: 409, code: "ORDER_NOT_PAYABLE", message: "Order is no longer payable" };
    }
    if (order.payments.some((payment) => (payment.purpose || "SALE") === purpose && ["SUCCEEDED", "PARTIALLY_REFUNDED", "REFUNDED"].includes(payment.status))) {
      throw { status: 409, code: "ORDER_ALREADY_PAID", message: "Order already has a successful payment" };
    }
    const payment = purpose === "COD_DEPOSIT"
      ? await tx.payment.findFirst({ where: { orderId: Number(orderReferenceId), purpose: "COD_DEPOSIT", status: { in: ["PENDING", "PROCESSING", "FAILED"] } }, orderBy: { id: "desc" } })
      : null;
    const activePayment = payment
      ? await tx.payment.update({ where: { id: payment.id }, data: { method: provider, amount: Number(amount), status: "PROCESSING" } })
      : await tx.payment.create({ data: { orderId: Number(orderReferenceId), method: provider, purpose, amount: Number(amount), status: "PROCESSING" } });
    const attempt = await tx.paymentAttempt.create({
      data: {
        orderId: Number(orderReferenceId),
        paymentId: activePayment.id,
        provider,
        purpose,
        amount: Number(amount),
        status: "CREATED",
        idempotencyKey: key,
        description: description || DEFAULT_DESCRIPTION,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      },
    });
    await tx.order.update({
      where: { id: Number(orderReferenceId) },
      data: purpose === "COD_DEPOSIT" ? {} : { paymentMethod: provider },
    });
    return { attempt, reused: false };
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    if (error?.code === "P2002") {
      const raced = await prisma.paymentAttempt.findUnique({ where: { idempotencyKey: key } });
      if (raced && Number(raced.orderId) === Number(orderReferenceId) && Number(raced.amount) === Number(amount) && raced.provider === provider && (raced.purpose || "SALE") === purpose) {
        return { attempt: raced, reused: true };
      }
    }
    throw error;
  }
}

async function markPaymentAttemptPending(attemptId, { providerReference, checkoutUrl, providerPayload }) {
  return prisma.paymentAttempt.update({
    where: { id: Number(attemptId) },
    data: {
      status: "PENDING",
      providerReference,
      checkoutUrl,
      providerPayload,
    },
  });
}

async function markPaymentAttemptCreationFailed(attemptId, error) {
  return prisma.$transaction(async (tx) => {
    const attempt = await tx.paymentAttempt.update({
      where: { id: Number(attemptId) },
      data: {
        status: "FAILED",
        failureCode: error?.code || "PROVIDER_CREATE_FAILED",
        failureMessage: String(error?.message || "Provider payment creation failed").slice(0, 500),
        completedAt: new Date(),
      },
    });
    if (attempt.paymentId) {
      await tx.payment.update({ where: { id: attempt.paymentId }, data: { status: "FAILED" } });
    }
    return attempt;
  });
}

async function processVerifiedCallback({ provider, eventKey, providerReference, providerTransaction, amount, succeeded, payload }) {
  return prisma.$transaction(async (tx) => {
    const attempt = await tx.paymentAttempt.findFirst({
      where: { provider, providerReference: String(providerReference || "") },
      include: { payment: true, order: true },
    });
    if (!attempt) {
      throw { status: 404, code: "PAYMENT_ATTEMPT_NOT_FOUND", message: "Payment attempt not found for provider callback" };
    }
    if (Math.round(Number(attempt.amount)) !== Math.round(Number(amount))) {
      throw { status: 400, code: "PAYMENT_CALLBACK_AMOUNT_MISMATCH", message: "Callback amount does not match payment attempt" };
    }

    const existingEvent = await tx.paymentCallbackEvent.findUnique({
      where: { uq_payment_callback_provider_event: { provider, eventKey: String(eventKey) } },
    });
    if (existingEvent?.processed) {
      return { attempt, duplicate: true };
    }
    const event = existingEvent || await tx.paymentCallbackEvent.create({
      data: { attemptId: attempt.id, provider, eventKey: String(eventKey), payload, valid: true },
    });

    if (TERMINAL_ATTEMPT_STATUSES.has(attempt.status)) {
      await tx.paymentCallbackEvent.update({
        where: { id: event.id },
        data: { processed: true, processedAt: new Date(), result: `ALREADY_${attempt.status}` },
      });
      return { attempt, duplicate: true };
    }

    const nextAttemptStatus = succeeded ? "SUCCEEDED" : "FAILED";
    const nextPaymentStatus = succeeded ? "SUCCEEDED" : "FAILED";
    const completedAt = new Date();
    const updatedAttempt = await tx.paymentAttempt.update({
      where: { id: attempt.id },
      data: {
        status: nextAttemptStatus,
        providerTransaction: providerTransaction ? String(providerTransaction) : undefined,
        providerPayload: payload,
        completedAt,
        failureCode: succeeded ? null : "PROVIDER_REJECTED",
      },
    });
    if (attempt.paymentId) {
      await tx.payment.update({
        where: { id: attempt.paymentId },
        data: {
          status: nextPaymentStatus,
          transactionCode: providerTransaction ? String(providerTransaction).slice(0, 100) : String(providerReference).slice(0, 100),
          paidAt: succeeded ? completedAt : null,
        },
      });
    }
    if (succeeded && attempt.purpose === "COD_DEPOSIT") {
      const transitioned = await tx.order.updateMany({
        where: { id: attempt.orderId, status: "AWAITING_DEPOSIT", depositStatus: "AWAITING_PAYMENT" },
        data: { status: "PENDING_CONFIRMATION", depositStatus: "PAID" },
      });
      if (transitioned.count === 1) {
        await tx.orderStatusHistory.create({
          data: { orderId: attempt.orderId, oldStatus: "AWAITING_DEPOSIT", newStatus: "PENDING_CONFIRMATION", changedBy: attempt.order.customerId },
        });
      }
    }
    await tx.paymentCallbackEvent.update({
      where: { id: event.id },
      data: { processed: true, processedAt: completedAt, result: nextAttemptStatus },
    });
    return { attempt: updatedAttempt, duplicate: false };
  });
}

export {
  beginPaymentAttempt,
  markPaymentAttemptCreationFailed,
  markPaymentAttemptPending,
  processVerifiedCallback,
};
