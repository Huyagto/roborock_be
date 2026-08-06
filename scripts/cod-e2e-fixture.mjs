import prisma from "@/config/prisma.js";

const [action, rawId] = process.argv.slice(2);

async function setup() {
  const customer = await prisma.user.findFirst({ where: { role: { name: "CUSTOMER" }, status: "ACTIVE" }, select: { id: true } });
  const branch = await prisma.branch.findFirst({ where: { status: "ACTIVE" }, orderBy: { id: "asc" }, select: { id: true } });
  if (!customer || !branch) throw new Error("COD E2E fixture requires one active customer and branch");
  const order = await prisma.order.create({
    data: {
      code: `COD-E2E-${Date.now()}`,
      customerId: customer.id,
      branchId: branch.id,
      shippingAddress: "Khách E2E | 0900000000 | cod-e2e@example.com | 1 Nguyễn Huệ, Quận 1",
      paymentMethod: "COD",
      codDepositProvider: "VNPAY",
      depositAmount: 500_000,
      codAmountDue: 9_500_000,
      depositStatus: "PAID",
      status: "SHIPPING",
      totalAmount: 10_000_000,
      shippingFee: 30_000,
      shippedAt: new Date(),
      note: "Disposable Playwright COD integration fixture",
    },
    select: { id: true, code: true, branchId: true },
  });
  return order;
}

async function inspect(id) {
  return prisma.order.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      deliveryFailureReason: true,
      outboundShippingCost: true,
      returnShippingCost: true,
      depositForfeitedAmount: true,
      depositRefundedAmount: true,
      depositDecisionNote: true,
      statusHistories: { select: { oldStatus: true, newStatus: true }, orderBy: { changedAt: "asc" } },
    },
  });
}

async function cleanup(id) {
  await prisma.$transaction(async (tx) => {
    await tx.notification.deleteMany({ where: { title: { contains: `#${id}` } } });
    await tx.auditLog.deleteMany({ where: { description: { contains: `#${id}` } } });
    await tx.order.deleteMany({ where: { id, note: "Disposable Playwright COD integration fixture" } });
  });
  return { id, removed: true };
}

try {
  const id = Number(rawId || 0);
  const result = action === "setup"
    ? await setup()
    : action === "inspect" && id > 0
      ? await inspect(id)
      : action === "cleanup" && id > 0
        ? await cleanup(id)
        : (() => { throw new Error("Usage: cod-e2e-fixture.mjs setup|inspect|cleanup [id]"); })();
  console.log(`COD_E2E_RESULT=${JSON.stringify(result)}`);
} finally {
  await prisma.$disconnect();
}
