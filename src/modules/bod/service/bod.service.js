import prisma from "@/config/prisma.js";

function normalizeLimit(value) {
  const limit = Number(value);
  return Number.isInteger(limit) && limit > 0 ? Math.min(limit, 200) : 50;
}

function listPartners(limit) {
  return prisma.partner.findMany({ orderBy: { createdAt: "desc" }, take: normalizeLimit(limit) });
}

function listCampaigns(limit) {
  return prisma.campaign.findMany({
    include: { partner: { select: { id: true, name: true } } },
    orderBy: { createdAt: "desc" },
    take: normalizeLimit(limit),
  });
}

function listLeads(limit) {
  return prisma.lead.findMany({
    include: { campaign: { select: { id: true, name: true } } },
    orderBy: { createdAt: "desc" },
    take: normalizeLimit(limit),
  });
}

function listContracts(limit) {
  return prisma.contract.findMany({
    include: {
      partner: { select: { id: true, name: true } },
      creator: { select: { id: true, fullName: true } },
    },
    orderBy: { createdAt: "desc" },
    take: normalizeLimit(limit),
  });
}

async function getPerformanceSummary() {
  const [customers, leads, revenueAggregate, cancelled, latestOrders] = await Promise.all([
    prisma.user.count({ where: { role: { name: "CUSTOMER" } } }),
    prisma.lead.count({ where: { status: "NEW" } }),
    prisma.order.aggregate({
      _sum: { totalAmount: true },
      where: {
        status: "DELIVERED",
        payments: { some: { status: { in: ["SUCCEEDED", "PARTIALLY_REFUNDED"] } } },
      },
    }),
    prisma.order.count({ where: { status: "CANCELLED" } }),
    prisma.order.findMany({
      take: 5,
      orderBy: { createdAt: "desc" },
      select: { id: true, status: true, totalAmount: true, createdAt: true },
    }),
  ]);

  return { customers, leads, revenue: revenueAggregate._sum.totalAmount || 0, cancelled, latestOrders };
}

export { getPerformanceSummary, listCampaigns, listContracts, listLeads, listPartners };
