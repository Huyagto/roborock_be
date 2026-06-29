import prisma from "@/config/prisma.js";

async function listPartners(req, res) {
  const { limit = 50 } = req.query;
  const partners = await prisma.partner.findMany({
    orderBy: { createdAt: "desc" },
    take: Number(limit),
  });
  res.json(partners);
}

async function listCampaigns(req, res) {
  const { limit = 50 } = req.query;
  const campaigns = await prisma.campaign.findMany({
    include: {
      partner: { select: { id: true, name: true } }
    },
    orderBy: { createdAt: "desc" },
    take: Number(limit),
  });
  res.json(campaigns);
}

async function listLeads(req, res) {
  const { limit = 50 } = req.query;
  const leads = await prisma.lead.findMany({
    include: {
      campaign: { select: { id: true, name: true } }
    },
    orderBy: { createdAt: "desc" },
    take: Number(limit),
  });
  res.json(leads);
}

async function listContracts(req, res) {
  const { limit = 50 } = req.query;
  const contracts = await prisma.contract.findMany({
    include: {
      partner: { select: { id: true, name: true } },
      creator: { select: { id: true, fullName: true } }
    },
    orderBy: { createdAt: "desc" },
    take: Number(limit),
  });
  res.json(contracts);
}

async function getPerformanceSummary(req, res) {
  // A mock summary of performance
  res.json({
    customers: await prisma.user.count({ where: { role: { name: "CUSTOMER" } } }),
    leads: await prisma.lead.count({ where: { status: "NEW" } }),
    revenue: await prisma.order.aggregate({ _sum: { totalAmount: true }, where: { status: "COMPLETED" } }).then(agg => agg._sum.totalAmount || 0),
    cancelled: await prisma.order.count({ where: { status: "CANCELLED" } }),
    latestOrders: await prisma.order.findMany({
      take: 5,
      orderBy: { createdAt: "desc" },
      select: { id: true, status: true, totalAmount: true, createdAt: true }
    })
  });
}

export default {
  listPartners,
  listCampaigns,
  listLeads,
  listContracts,
  getPerformanceSummary
};
