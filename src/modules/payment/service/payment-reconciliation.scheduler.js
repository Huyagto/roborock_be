import cron from "node-cron";
import prisma from "@/config/prisma.js";
import env from "@/config/env.js";
import { reconcilePendingAttempts } from "./payment.service.js";

let running = false;

async function notifyRepeatedFailures() {
  const attempts = await prisma.paymentAttempt.findMany({
    where: { reconciliationFailures: 3, status: { in: ["CREATED", "PENDING"] } },
    select: { id: true, provider: true, providerReference: true, failureMessage: true },
  });
  if (!attempts.length) return;
  const users = await prisma.user.findMany({ where: { role: { name: "OPERATIONS_MANAGER" }, status: "ACTIVE" }, select: { id: true } });
  if (!users.length) return;
  await prisma.notification.createMany({ data: attempts.flatMap((attempt) => users.map((user) => ({
    userId: user.id,
    title: `Đối soát ${attempt.provider} cần kiểm tra`,
    message: `Payment attempt #${attempt.id} (${attempt.providerReference || "chưa có mã"}) lỗi 3 lần liên tiếp. ${attempt.failureMessage || ""}`.slice(0, 1000),
  }))) });
}

async function runPaymentReconciliation() {
  if (running) return { skipped: true };
  running = true;
  try {
    const result = await reconcilePendingAttempts({ limit: 100, trigger: "SCHEDULED" });
    await notifyRepeatedFailures();
    return result;
  } finally { running = false; }
}

function startPaymentReconciliationScheduler() {
  if (!env.PAYMENT_RECONCILIATION_ENABLED) return null;
  if (!cron.validate(env.PAYMENT_RECONCILIATION_CRON)) throw new Error("Invalid PAYMENT_RECONCILIATION_CRON");
  return cron.schedule(env.PAYMENT_RECONCILIATION_CRON, () => void runPaymentReconciliation().catch((error) => console.error("Payment reconciliation failed", error)));
}

export { runPaymentReconciliation, startPaymentReconciliationScheduler };
