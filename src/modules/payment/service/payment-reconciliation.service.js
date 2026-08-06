import env from "@/config/env.js";
import prisma from "@/config/prisma.js";
import { createHmacSha256 } from "@/modules/payment/utils/zalopay.util.js";
import { queryVnpayPayment } from "./vnpay.service.js";
import { formatVnpayDate } from "../utils/vnpay.util.js";
import { TERMINAL_ATTEMPT_STATUSES } from "./payment.shared.js";
import { processVerifiedCallback } from "./payment-attempt.service.js";

async function reconcilePendingAttemptsCore({ limit = 50 } = {}) {
  const attempts = await prisma.paymentAttempt.findMany({
    where: { status: { in: ["CREATED", "PENDING"] } },
    orderBy: { updatedAt: "asc" },
    take: Math.min(200, Math.max(1, Number(limit) || 50)),
  });
  const now = new Date();
  let expired = 0;
  let reconciled = 0;
  let providerErrors = 0;
  for (const attempt of attempts) {
    if (attempt.expiresAt && attempt.expiresAt <= now) {
      await prisma.$transaction(async (tx) => {
        await tx.paymentAttempt.update({
          where: { id: attempt.id },
          data: { status: "EXPIRED", completedAt: now, lastReconciledAt: now, failureCode: "PAYMENT_EXPIRED" },
        });
        if (attempt.paymentId) {
          await tx.payment.update({ where: { id: attempt.paymentId }, data: { status: "FAILED" } });
        }
      });
      expired += 1;
    } else {
      try {
        let result;
        if (attempt.provider === "ZALOPAY") {
          const appId = env.ZALOPAY_APP_ID;
          const mac = createHmacSha256(`${appId}|${attempt.providerReference}|${env.ZALOPAY_KEY1}`, env.ZALOPAY_KEY1);
          const endpoint = process.env.ZALOPAY_QUERY_ENDPOINT || String(env.ZALOPAY_ENDPOINT).replace(/\/create(?:\?.*)?$/, "/query");
          const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify({ app_id: Number(appId), app_trans_id: attempt.providerReference, mac }) });
          const raw = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error("ZaloPay query failed");
          result = { pending: raw.is_processing || Number(raw.return_code) === 3 || Number(raw.return_code) === 0, succeeded: Number(raw.return_code) === 1, failed: Number(raw.return_code) === 2, amount: Number(raw.amount || attempt.amount), transaction: raw.zp_trans_id, raw };
        } else {
          result = await queryVnpayPayment({ providerReference: attempt.providerReference, transactionDate: attempt.providerPayload?.vnp_CreateDate || formatVnpayDate(attempt.createdAt), orderInfo: attempt.providerPayload?.vnp_OrderInfo || attempt.description });
        }
        if (result.succeeded || result.failed) {
          await processVerifiedCallback({ provider: attempt.provider, eventKey: `RECON-${attempt.id}-${result.transaction || result.raw?.return_code}`, providerReference: attempt.providerReference, providerTransaction: result.transaction, amount: result.amount || attempt.amount, succeeded: result.succeeded, payload: result.raw });
          reconciled += 1;
        } else await prisma.paymentAttempt.update({ where: { id: attempt.id }, data: { lastReconciledAt: now, providerPayload: result.raw, reconciliationFailures: 0 } });
      } catch (error) {
        providerErrors += 1;
        await prisma.paymentAttempt.update({ where: { id: attempt.id }, data: { lastReconciledAt: now, reconciliationFailures: { increment: 1 }, failureMessage: `Reconciliation: ${String(error.message || error).slice(0, 450)}` } });
      }
    }
  }
  return { scanned: attempts.length, expired, reconciled, providerErrors, pending: attempts.length - expired - reconciled };
}

async function reconcilePendingAttempts({ limit = 50, trigger = "MANUAL" } = {}) {
  const run = await prisma.paymentReconciliationRun.create({ data: { trigger } });
  try {
    const result = await reconcilePendingAttemptsCore({ limit });
    await prisma.paymentReconciliationRun.update({ where: { id: run.id }, data: { status: "COMPLETED", ...result, completedAt: new Date() } });
    return { ...result, runId: run.id };
  } catch (error) {
    await prisma.paymentReconciliationRun.update({ where: { id: run.id }, data: { status: "FAILED", errorMessage: String(error.message || error).slice(0, 500), completedAt: new Date() } });
    throw error;
  }
}

async function listReconciliationRuns({ limit = 20 } = {}) {
  return prisma.paymentReconciliationRun.findMany({ orderBy: { startedAt: "desc" }, take: Math.min(100, Math.max(1, Number(limit) || 20)) });
}

export {
  listReconciliationRuns,
  reconcilePendingAttempts,
};
