import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";
import {
  CUSTOMER_CONTACT_SELECT,
  CUSTOMER_TICKET_WORKBENCH_SELECT,
} from "@/modules/customer-care/repository/customer-care.selectors.js";
import { POS_REVENUE_STATUSES } from "@/modules/customer-care/domain/customer-care.constants.js";

async function getCustomerCareHistory(customerId) {
  const customer = await prisma.user.findFirst({
    where: {
      id: Number(customerId),
      role: { name: ROLES.CUSTOMER },
      deletedAt: null,
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      status: true,
      createdAt: true,
      profiles: {
        select: {
          phone: true,
          address: true,
          isDefault: true,
        },
        orderBy: { isDefault: "desc" },
      },
      orders: {
        select: {
          id: true,
          status: true,
          totalAmount: true,
          shippingAddress: true,
          trackingNumber: true,
          note: true,
          createdAt: true,
          branch: { select: { id: true, name: true } },
          items: { select: { id: true, quantity: true, price: true, product: { select: { id: true, name: true, sku: true } } } },
          payments: { select: { id: true, method: true, amount: true, status: true, paidAt: true } },
          statusHistories: {
            select: {
              id: true,
              oldStatus: true,
              newStatus: true,
              changedAt: true,
              changer: { select: { id: true, fullName: true } },
            },
            orderBy: { changedAt: "desc" },
            take: 20,
          },
        },
        orderBy: { createdAt: "desc" },
        take: 20,
      },
      ticketsCreated: {
        select: CUSTOMER_TICKET_WORKBENCH_SELECT,
        orderBy: { createdAt: "desc" },
        take: 30,
      },
    },
  });

  if (!customer) return null;

  const customerTokens = getCustomerCareSearchTokens(customer);
  const posOrders = await prisma.posOrder.findMany({
    where: {
      status: { in: POS_REVENUE_STATUSES },
      OR: [
        { customerId: Number(customerId) },
        { customerId: null, note: { not: null } },
      ],
    },
    select: {
      id: true,
      customerId: true,
      totalAmount: true,
      paymentMethod: true,
      status: true,
      createdAt: true,
      note: true,
      branch: { select: { id: true, name: true } },
      items: {
        select: {
          id: true,
          productId: true,
          quantity: true,
          price: true,
          product: {
            select: {
              id: true,
              name: true,
              sku: true,
              thumbnail: true,
              images: {
                where: { deletedAt: null },
                select: { imageUrl: true },
                orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }, { id: "asc" }],
                take: 5,
              },
            },
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return {
    ...customer,
    posOrders: posOrders
      .filter((order) => Number(order.customerId) === Number(customerId) || posOrderNoteMatchesCustomer(order, customerTokens))
      .map((order) => {
        const sanitizedOrder = { ...order };
        delete sanitizedOrder.note;
        return {
          ...sanitizedOrder,
          code: `POS-${order.id}`,
        };
      }),
  };
}

function normalizeCareSearchValue(value) {
  return String(value || "").trim().toLowerCase();
}

function normalizeCarePhoneValue(value) {
  return String(value || "").replace(/\D/g, "");
}

function getCustomerCareSearchTokens(customer) {
  const profile = customer?.profiles?.[0] || {};
  return [
    customer?.fullName,
    customer?.email,
    profile?.phone,
    normalizeCarePhoneValue(profile?.phone),
  ]
    .map(normalizeCareSearchValue)
    .filter((token) => token.length >= 2);
}

function posOrderNoteMatchesCustomer(order, customerTokens = []) {
  const normalizedNote = normalizeCareSearchValue(order?.note || "");
  const normalizedDigits = normalizeCarePhoneValue(normalizedNote);
  return customerTokens.some((token) => {
    if (/^\d+$/.test(token)) return token.length >= 8 && normalizedDigits.includes(token);
    return normalizedNote.includes(token);
  });
}

async function getPosOrderForCustomerTicket(posOrderId, customerId) {
  const customer = await prisma.user.findFirst({
    where: {
      id: Number(customerId),
      role: { name: ROLES.CUSTOMER },
      deletedAt: null,
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      profiles: {
        select: { phone: true, address: true, isDefault: true },
        orderBy: { isDefault: "desc" },
        take: 1,
      },
    },
  });
  if (!customer) return null;

  const order = await prisma.posOrder.findFirst({
    where: {
      id: Number(posOrderId),
      OR: [
        { customerId: Number(customerId) },
        { customerId: null, note: { not: null } },
      ],
    },
    select: {
      id: true,
      customerId: true,
      branchId: true,
      totalAmount: true,
      paymentMethod: true,
      status: true,
      createdAt: true,
      note: true,
      branch: { select: { id: true, name: true } },
      customer: { select: CUSTOMER_CONTACT_SELECT },
      items: {
        select: {
          id: true,
          productId: true,
          quantity: true,
          price: true,
          product: {
            select: {
              id: true,
              name: true,
              sku: true,
              thumbnail: true,
              images: {
                where: { deletedAt: null },
                select: { imageUrl: true },
                orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }, { id: "asc" }],
                take: 5,
              },
            },
          },
        },
      },
    },
  });

  if (!order) return null;
  const matched = Number(order.customerId) === Number(customerId)
    || posOrderNoteMatchesCustomer(order, getCustomerCareSearchTokens(customer));
  if (!matched) return null;

  return {
    ...order,
    customerId: order.customerId || Number(customerId),
    customer: order.customer || customer,
    code: `POS-${order.id}`,
  };
}

export {
  getCustomerCareHistory,
  getPosOrderForCustomerTicket,
};
