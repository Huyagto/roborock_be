import prisma from "@/config/prisma.js";
import { normalizeOrderCustomer } from "@/modules/workbench/repository/workbench.normalizers.js";
import { CUSTOMER_CONTACT_SELECT } from "@/modules/workbench/repository/workbench.selectors.js";
import {
  decimalToNumber,
  normalizePosOrder,
} from "@/modules/workbench/repository/workbench.repository.helpers.js";

async function getPosOrderInvoice({ branchIds, id }) {
  const invoice = await prisma.posOrder.findFirst({
    where: {
      id: Number(id),
      ...(branchIds ? { branchId: { in: branchIds } } : {}),
    },
    select: {
      id: true,
      totalAmount: true,
      paymentMethod: true,
      status: true,
      note: true,
      createdAt: true,
      branch: {
        select: {
          id: true,
          name: true,
          address: true,
          city: true,
          district: true,
          phone: true,
          email: true,
        },
      },
      staff: { select: { id: true, fullName: true, email: true } },
      items: {
        select: {
          id: true,
          quantity: true,
          price: true,
          product: { select: { id: true, name: true, sku: true } },
        },
      },
      payments: {
        select: {
          id: true,
          method: true,
          amount: true,
          status: true,
          transactionCode: true,
          paidAt: true,
        },
      },
    },
  });

  return normalizePosOrder(invoice);
}

async function listProcurementApprovalHistory({ branchIds, limit = 50 }) {
  const items = await prisma.procurementRequest.findMany({
    where: branchIds ? { warehouse: { branchId: { in: branchIds } } } : {},
    select: {
      id: true,
      status: true,
      note: true,
      createdAt: true,
      supervisorApprovedAt: true,
      opsReviewedAt: true,
      bodApprovedAt: true,
      completedAt: true,
      warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
      supplier: { select: { id: true, name: true } },
      requester: { select: { id: true, fullName: true } },
      supervisorApprover: { select: { id: true, fullName: true } },
      opsReviewer: { select: { id: true, fullName: true } },
      bodApprover: { select: { id: true, fullName: true } },
      importReceipt: { select: { id: true, createdAt: true } },
    },
    orderBy: { createdAt: "desc" },
    take: Number(limit),
  });

  return items.map((item) => ({
    ...item,
    approvalHistory: [
      { step: "REQUESTED", at: item.createdAt, by: item.requester },
      item.supervisorApprovedAt ? { step: "SUPERVISOR_APPROVED", at: item.supervisorApprovedAt, by: item.supervisorApprover } : null,
      item.opsReviewedAt ? { step: "OPS_REVIEWED", at: item.opsReviewedAt, by: item.opsReviewer } : null,
      item.bodApprovedAt ? { step: "BOD_APPROVED", at: item.bodApprovedAt, by: item.bodApprover } : null,
      item.completedAt ? { step: "COMPLETED", at: item.completedAt, by: item.requester, importReceipt: item.importReceipt } : null,
    ].filter(Boolean),
  }));
}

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
    prisma.order.aggregate({ where: { ...orderWhere, status: { not: "CANCELLED" } }, _sum: { totalAmount: true } }),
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
  getPosOrderInvoice,
  listFaultyProductDecisionHistory,
  listProcurementApprovalHistory,
};
