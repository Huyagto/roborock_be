import prisma from "@/config/prisma.js";
import {
  normalizeOrderCustomer,
} from "@/modules/customer-care/repository/customer-care.normalizers.js";
import {
  CUSTOMER_CONTACT_SELECT,
} from "@/modules/customer-care/repository/customer-care.selectors.js";
import {
  decimalToNumber,
} from "@/modules/reporting/domain/reporting.normalizers.js";

async function listFaultyProductDecisionHistory({ branchIds, limit = 50 }) {
  const items = await prisma.faultyProduct.findMany({
    where: branchIds ? { warehouse: { branchId: { in: branchIds } } } : {},
    select: {
      id: true,
      quantity: true,
      reason: true,
      status: true,
      createdAt: true,
      resolvedAt: true,
      warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
      product: { select: { id: true, name: true, sku: true } },
      reporter: { select: { id: true, fullName: true } },
      resolver: { select: { id: true, fullName: true } },
      diagnostics: {
        select: {
          id: true,
          issue: true,
          status: true,
          createdAt: true,
          technician: { select: { id: true, fullName: true } },
        },
        orderBy: { createdAt: "asc" },
      },
    },
    orderBy: { createdAt: "desc" },
    take: Number(limit),
  });

  return items.map((item) => ({
    ...item,
    decisionHistory: [
      { step: "REPORTED", at: item.createdAt, by: item.reporter, status: item.status, reason: item.reason },
      ...item.diagnostics.map((diagnostic) => ({
        step: "DIAGNOSED",
        at: diagnostic.createdAt,
        by: diagnostic.technician,
        status: diagnostic.status,
        issue: diagnostic.issue,
      })),
      item.resolvedAt ? { step: "RESOLVED", at: item.resolvedAt, by: item.resolver, status: item.status } : null,
    ].filter(Boolean),
  }));
}

async function getBodSummary({ branchIds }) {
  const orderWhere = branchIds ? { branchId: { in: branchIds } } : {};
  const [customers, leads, revenue, cancelled, latestOrders] = await Promise.all([
    prisma.user.count({ where: { role: { name: "CUSTOMER" }, deletedAt: null } }),
    prisma.order.count({ where: { ...orderWhere, status: "PENDING_CONFIRMATION" } }),
    prisma.order.aggregate({
      where: {
        ...orderWhere,
        status: { not: "CANCELLED" },
        payments: { some: { status: { in: ["SUCCEEDED", "PARTIALLY_REFUNDED"] } } },
      },
      _sum: { totalAmount: true },
    }),
    prisma.order.count({ where: { ...orderWhere, status: "CANCELLED" } }),
    prisma.order.findMany({
      where: orderWhere,
      select: {
        id: true,
        status: true,
        totalAmount: true,
        createdAt: true,
        customer: { select: CUSTOMER_CONTACT_SELECT },
        branch: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
  ]);

  return {
    customers,
    leads,
    revenue: decimalToNumber(revenue._sum.totalAmount),
    cancelled,
      latestOrders: latestOrders.map((order) => ({
        ...normalizeOrderCustomer(order),
        totalAmount: decimalToNumber(order.totalAmount),
      })),
  };
}

export {
  getBodSummary,
  listFaultyProductDecisionHistory,
};
