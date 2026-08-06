import prisma from "@/config/prisma.js";
import {
  DEFAULT_DESCRIPTION,
  PAYABLE_ORDER_STATUSES,
  TERMINAL_ATTEMPT_STATUSES,
  normalizeIdempotencyKey,
} from "./payment.shared.js";
import { createOrderFromCheckoutAttempt } from "./checkout-payment.service.js";

async function beginPaymentAttempt({
  provider,
  orderReferenceId,
  amount,
  purpose = "SALE",
  description,
  idempotencyKey,
}) {
  const key = normalizeIdempotencyKey(
    idempotencyKey,
    provider,
    orderReferenceId,
  );
  const existing = await prisma.paymentAttempt.findUnique({
    where: { idempotencyKey: key },
  });
  if (existing) {
    if (
      Number(existing.orderId) !== Number(orderReferenceId)
      || Number(existing.amount) !== Number(amount)
      || existing.provider !== provider
      || (existing.purpose || "SALE") !== purpose
    ) {
      throw {
        status: 409,
        code: "IDEMPOTENCY_KEY_CONFLICT",
        message: "Idempotency key was already used for another payment",
      };
    }
    return { attempt: existing, reused: true };
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: Number(orderReferenceId) },
        select: {
          customerId: true,
          status: true,
          payments: { select: { status: true, purpose: true } },
        },
      });
      if (!order || !PAYABLE_ORDER_STATUSES.has(String(order.status))) {
        throw {
          status: 409,
          code: "ORDER_NOT_PAYABLE",
          message: "Order is no longer payable",
        };
      }
      if (
        order.payments.some(
          (payment) =>
            (payment.purpose || "SALE") === purpose
            && ["SUCCEEDED", "PARTIALLY_REFUNDED", "REFUNDED"].includes(
              payment.status,
            ),
        )
      ) {
        throw {
          status: 409,
          code: "ORDER_ALREADY_PAID",
          message: "Order already has a successful payment",
        };
      }
      const payment = purpose === "COD_DEPOSIT"
        ? await tx.payment.findFirst({
            where: {
              orderId: Number(orderReferenceId),
              purpose: "COD_DEPOSIT",
              status: { in: ["PENDING", "PROCESSING", "FAILED"] },
            },
            orderBy: { id: "desc" },
          })
        : null;
      const activePayment = payment
        ? await tx.payment.update({
            where: { id: payment.id },
            data: {
              method: provider,
              amount: Number(amount),
              status: "PROCESSING",
            },
          })
        : await tx.payment.create({
            data: {
              orderId: Number(orderReferenceId),
              method: provider,
              purpose,
              amount: Number(amount),
              status: "PROCESSING",
            },
          });
      const attempt = await tx.paymentAttempt.create({
        data: {
          orderId: Number(orderReferenceId),
          customerId: order.customerId,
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
      const raced = await prisma.paymentAttempt.findUnique({
        where: { idempotencyKey: key },
      });
      if (
        raced
        && Number(raced.orderId) === Number(orderReferenceId)
        && Number(raced.amount) === Number(amount)
        && raced.provider === provider
        && (raced.purpose || "SALE") === purpose
      ) {
        return { attempt: raced, reused: true };
      }
    }
    throw error;
  }
}

function stableJson(value) {
  if (Array.isArray(value)) return value.map(stableJson);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, child]) => [key, stableJson(child)]),
    );
  }
  return value;
}

function hasSameCheckoutIntent(existing, input) {
  return Number(existing.customerId) === Number(input.customerId)
    && Number(existing.amount) === Number(input.amount)
    && existing.provider === input.provider
    && (existing.purpose || "SALE") === input.purpose
    && JSON.stringify(stableJson(existing.checkoutPayload))
      === JSON.stringify(stableJson(input.checkoutPayload));
}

async function beginCheckoutPaymentAttempt({
  provider,
  customerId,
  checkoutPayload,
  amount,
  purpose = "SALE",
  description,
  idempotencyKey,
}) {
  const input = {
    provider,
    customerId: Number(customerId),
    checkoutPayload,
    amount: Number(amount),
    purpose,
  };
  const key = normalizeIdempotencyKey(
    idempotencyKey,
    provider,
    "checkout:" + input.customerId,
  );
  const existing = await prisma.paymentAttempt.findUnique({
    where: { idempotencyKey: key },
  });
  if (existing) {
    if (!hasSameCheckoutIntent(existing, input)) {
      throw {
        status: 409,
        code: "IDEMPOTENCY_KEY_CONFLICT",
        message: "Idempotency key was already used for another payment",
      };
    }
    return { attempt: existing, reused: true };
  }

  try {
    const attempt = await prisma.paymentAttempt.create({
      data: {
        customerId: input.customerId,
        provider,
        purpose,
        amount: input.amount,
        checkoutPayload,
        status: "CREATED",
        idempotencyKey: key,
        description: description || DEFAULT_DESCRIPTION,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      },
    });
    return { attempt, reused: false };
  } catch (error) {
    if (error?.code === "P2002") {
      const raced = await prisma.paymentAttempt.findUnique({
        where: { idempotencyKey: key },
      });
      if (raced && hasSameCheckoutIntent(raced, input)) {
        return { attempt: raced, reused: true };
      }
    }
    throw error;
  }
}

async function markPaymentAttemptPending(
  attemptId,
  { providerReference, checkoutUrl, providerPayload },
) {
  await prisma.paymentAttempt.updateMany({
    where: { id: Number(attemptId), status: "CREATED" },
    data: {
      status: "PENDING",
      providerReference,
      checkoutUrl,
      providerPayload,
    },
  });
  const attempt = await prisma.paymentAttempt.findUnique({
    where: { id: Number(attemptId) },
  });
  if (!attempt) {
    throw {
      status: 404,
      code: "PAYMENT_ATTEMPT_NOT_FOUND",
      message: "Payment attempt not found",
    };
  }
  return attempt;
}

async function markPaymentAttemptCreationFailed(attemptId, error) {
  return prisma.$transaction(async (tx) => {
    const completedAt = new Date();
    const claimed = await tx.paymentAttempt.updateMany({
      where: { id: Number(attemptId), status: "CREATED" },
      data: {
        status: "FAILED",
        failureCode: error?.code || "PROVIDER_CREATE_FAILED",
        failureMessage: String(
          error?.message || "Provider payment creation failed",
        ).slice(0, 500),
        completedAt,
      },
    });
    const attempt = await tx.paymentAttempt.findUnique({
      where: { id: Number(attemptId) },
    });
    if (!attempt) {
      throw {
        status: 404,
        code: "PAYMENT_ATTEMPT_NOT_FOUND",
        message: "Payment attempt not found",
      };
    }
    if (claimed.count === 1 && attempt.paymentId) {
      await tx.payment.update({
        where: { id: attempt.paymentId },
        data: { status: "FAILED" },
      });
    }
    return attempt;
  });
}

async function processVerifiedCallback({
  provider,
  eventKey,
  providerReference,
  providerTransaction,
  amount,
  succeeded,
  payload,
}) {
  return prisma.$transaction(async (tx) => {
    const attempt = await tx.paymentAttempt.findFirst({
      where: {
        provider,
        providerReference: String(providerReference || ""),
      },
      include: { payment: true, order: true },
    });
    if (!attempt) {
      throw {
        status: 404,
        code: "PAYMENT_ATTEMPT_NOT_FOUND",
        message: "Payment attempt not found for provider callback",
      };
    }
    if (Math.round(Number(attempt.amount)) !== Math.round(Number(amount))) {
      throw {
        status: 400,
        code: "PAYMENT_CALLBACK_AMOUNT_MISMATCH",
        message: "Callback amount does not match payment attempt",
      };
    }

    const event = await tx.paymentCallbackEvent.upsert({
      where: {
        uq_payment_callback_provider_event: {
          provider,
          eventKey: String(eventKey),
        },
      },
      update: {},
      create: {
        attemptId: attempt.id,
        provider,
        eventKey: String(eventKey),
        payload: payload || {},
        valid: true,
      },
    });
    if (event.attemptId !== attempt.id) {
      throw {
        status: 409,
        code: "PAYMENT_CALLBACK_EVENT_CONFLICT",
        message: "Payment callback event belongs to another attempt",
      };
    }
    if (event.processed) {
      return {
        attempt,
        orderId: attempt.orderId,
        duplicate: true,
      };
    }

    if (TERMINAL_ATTEMPT_STATUSES.has(attempt.status)) {
      await tx.paymentCallbackEvent.update({
        where: { id: event.id },
        data: {
          processed: true,
          processedAt: new Date(),
          result: "ALREADY_" + attempt.status,
        },
      });
      return {
        attempt,
        orderId: attempt.orderId,
        duplicate: true,
      };
    }

    const nextAttemptStatus = succeeded ? "SUCCEEDED" : "FAILED";
    const nextPaymentStatus = succeeded ? "SUCCEEDED" : "FAILED";
    const completedAt = new Date();
    const claimed = await tx.paymentAttempt.updateMany({
      where: {
        id: attempt.id,
        status: { in: ["CREATED", "PENDING"] },
      },
      data: {
        status: nextAttemptStatus,
        providerTransaction: providerTransaction
          ? String(providerTransaction)
          : undefined,
        providerPayload: payload || {},
        completedAt,
        failureCode: succeeded ? null : "PROVIDER_REJECTED",
        failureMessage: succeeded
          ? null
          : "Payment was declined or cancelled by provider",
      },
    });
    if (claimed.count !== 1) {
      const currentAttempt = await tx.paymentAttempt.findUnique({
        where: { id: attempt.id },
      });
      await tx.paymentCallbackEvent.update({
        where: { id: event.id },
        data: {
          processed: true,
          processedAt: completedAt,
          result: "ALREADY_" + (currentAttempt?.status || "PROCESSED"),
        },
      });
      return {
        attempt: currentAttempt || attempt,
        orderId: currentAttempt?.orderId || attempt.orderId,
        duplicate: true,
      };
    }

    let orderId = attempt.orderId;
    let paymentId = attempt.paymentId;
    if (succeeded && !attempt.orderId) {
      const materialized = await createOrderFromCheckoutAttempt(tx, attempt, {
        providerReference,
        providerTransaction,
        completedAt,
      });
      orderId = materialized.order.id;
      paymentId = materialized.payment.id;
      await tx.paymentAttempt.update({
        where: { id: attempt.id },
        data: { orderId, paymentId },
      });
    } else if (attempt.paymentId) {
      await tx.payment.update({
        where: { id: attempt.paymentId },
        data: {
          status: nextPaymentStatus,
          transactionCode: providerTransaction
            ? String(providerTransaction).slice(0, 100)
            : String(providerReference).slice(0, 100),
          paidAt: succeeded ? completedAt : null,
        },
      });
    }

    if (
      succeeded
      && attempt.orderId
      && attempt.purpose === "COD_DEPOSIT"
    ) {
      const transitioned = await tx.order.updateMany({
        where: {
          id: attempt.orderId,
          status: "AWAITING_DEPOSIT",
          depositStatus: "AWAITING_PAYMENT",
        },
        data: {
          status: "PENDING_CONFIRMATION",
          depositStatus: "PAID",
        },
      });
      if (transitioned.count === 1) {
        await tx.orderStatusHistory.create({
          data: {
            orderId: attempt.orderId,
            oldStatus: "AWAITING_DEPOSIT",
            newStatus: "PENDING_CONFIRMATION",
            changedBy: attempt.order.customerId,
          },
        });
      }
    }

    await tx.paymentCallbackEvent.update({
      where: { id: event.id },
      data: {
        processed: true,
        processedAt: completedAt,
        result: nextAttemptStatus,
      },
    });
    const updatedAttempt = await tx.paymentAttempt.findUnique({
      where: { id: attempt.id },
    });
    return {
      attempt: updatedAttempt,
      orderId,
      paymentId,
      duplicate: false,
    };
  }, { timeout: 20000, maxWait: 10000 });
}

export {
  beginCheckoutPaymentAttempt,
  beginPaymentAttempt,
  markPaymentAttemptCreationFailed,
  markPaymentAttemptPending,
  processVerifiedCallback,
};