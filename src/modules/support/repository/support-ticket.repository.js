import prisma from "@/config/prisma.js";
import { findServiceStaffRecipients } from "./support-staff.repository.js";

const customerTicketSelect = {
  id: true,
  type: true,
  status: true,
  subject: true,
  message: true,
  createdAt: true,
  updatedAt: true,
  branch: { select: { id: true, name: true } },
  customer: { select: { id: true, fullName: true, email: true } },
  product: { select: { id: true, name: true, sku: true } },
  order: { select: { id: true, code: true, status: true } },
};

const customerTicketListInclude = {
  branch: { select: { id: true, name: true } },
  order: {
    select: { id: true, code: true, deliveredAt: true },
  },
  posOrder: {
    select: { id: true, createdAt: true, status: true },
  },
  product: {
    select: {
      id: true,
      name: true,
      sku: true,
      thumbnail: true,
    },
  },
  assignedService: { select: { id: true, fullName: true } },
  assignedTech: { select: { id: true, fullName: true } },
};

async function findCustomerOrderForTicket({
  customerId,
  orderId,
}) {
  return prisma.order.findFirst({
    where: {
      id: Number(orderId),
      customerId: Number(customerId),
    },
    select: {
      id: true,
      code: true,
      branchId: true,
      status: true,
      items: {
        select: {
          productId: true,
          product: {
            select: { id: true, name: true, sku: true },
          },
        },
      },
    },
  });
}

async function findProductForTicket(productId) {
  return prisma.product.findUnique({
    where: { id: Number(productId) },
    select: { id: true, name: true, sku: true },
  });
}

async function createCustomerTicketRecord(
  data,
  { includeAiFields = true } = {},
) {
  return prisma.customerTicket.create({
    data,
    select: includeAiFields
      ? {
          ...customerTicketSelect,
          source: true,
          metadata: true,
        }
      : customerTicketSelect,
  });
}

async function notifyServiceStaffForTicket(ticket, branchId) {
  const recipients = await findServiceStaffRecipients(
    prisma,
    branchId,
  );
  if (!recipients.length) return;

  await prisma.notification.createMany({
    data: recipients.map((recipient) => ({
      userId: recipient.id,
      title: `Yêu cầu hỗ trợ #${ticket.id}`,
      message:
        `${ticket.customer?.fullName || ticket.customer?.email || "Khách hàng"} gửi yêu cầu ${ticket.type}: ${ticket.subject}`,
    })),
  });
}

async function listCustomerTicketSources(customerId) {
  const normalizedCustomerId = Number(customerId);
  const [tickets, cases] = await Promise.all([
    prisma.customerTicket.findMany({
      where: { customerId: normalizedCustomerId },
      include: customerTicketListInclude,
    }),
    prisma.afterSalesCase.findMany({
      where: { customerId: normalizedCustomerId },
    }),
  ]);

  return { tickets, cases };
}

async function listTicketSourceRelations({
  branchIds,
  orderIds,
  posOrderIds,
  productIds,
}) {
  const [products, branches, orders, posOrders] = await Promise.all([
    prisma.product.findMany({
      where: { id: { in: productIds } },
      select: {
        id: true,
        name: true,
        sku: true,
        thumbnail: true,
      },
    }),
    prisma.branch.findMany({
      where: { id: { in: branchIds } },
      select: { id: true, name: true },
    }),
    prisma.order.findMany({
      where: { id: { in: orderIds } },
      select: { id: true, code: true, deliveredAt: true },
    }),
    prisma.posOrder.findMany({
      where: { id: { in: posOrderIds } },
      select: { id: true, createdAt: true, status: true },
    }),
  ]);

  return { branches, orders, posOrders, products };
}

async function findCustomerTicketDetail({ customerId, ticketId }) {
  return prisma.customerTicket.findFirst({
    where: {
      id: Number(ticketId),
      customerId: Number(customerId),
    },
    include: {
      ...customerTicketListInclude,
      history: {
        orderBy: { createdAt: "asc" },
        include: {
          actor: {
            select: { id: true, fullName: true },
          },
        },
      },
    },
  });
}

async function findAfterSalesCaseDetail({ caseId, customerId }) {
  return prisma.afterSalesCase.findFirst({
    where: {
      id: Number(caseId),
      customerId: Number(customerId),
    },
    include: {
      history: { orderBy: { createdAt: "asc" } },
      evidence: { orderBy: { createdAt: "desc" } },
      faultyProduct: true,
    },
  });
}

async function loadAfterSalesCaseRelations(item) {
  const [product, branch, order, posOrder, staff] =
    await Promise.all([
      prisma.product.findUnique({
        where: { id: item.productId },
        select: {
          id: true,
          name: true,
          sku: true,
          thumbnail: true,
        },
      }),
      prisma.branch.findUnique({
        where: { id: item.branchId },
        select: { id: true, name: true },
      }),
      item.orderId
        ? prisma.order.findUnique({
            where: { id: item.orderId },
            select: {
              id: true,
              code: true,
              deliveredAt: true,
            },
          })
        : null,
      item.posOrderId
        ? prisma.posOrder.findUnique({
            where: { id: item.posOrderId },
            select: {
              id: true,
              createdAt: true,
              status: true,
            },
          })
        : null,
      prisma.user.findMany({
        where: {
          id: {
            in: [
              item.assignedServiceId,
              item.assignedTechId,
            ].filter(Boolean),
          },
        },
        select: { id: true, fullName: true },
      }),
    ]);

  return { branch, order, posOrder, product, staff };
}

export {
  createCustomerTicketRecord,
  findAfterSalesCaseDetail,
  findCustomerOrderForTicket,
  findCustomerTicketDetail,
  findProductForTicket,
  listCustomerTicketSources,
  listTicketSourceRelations,
  loadAfterSalesCaseRelations,
  notifyServiceStaffForTicket,
};
