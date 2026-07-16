import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";
import { normalizeTicketCustomer } from "@/modules/workbench/repository/workbench.normalizers.js";
import {
  CUSTOMER_CONTACT_SELECT,
  CUSTOMER_TICKET_WORKBENCH_SELECT,
} from "@/modules/workbench/repository/workbench.selectors.js";
import { POS_REVENUE_STATUSES } from "@/modules/workbench/repository/workbench.repository.constants.js";
import { notifyRole, notifyUsers } from "@/modules/workbench/repository/workbench-shared.repository.js";

async function listCustomers({ search }) {
  return prisma.user.findMany({
    where: {
      role: { name: "CUSTOMER" },
      deletedAt: null,
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: "insensitive" } },
              { email: { contains: search, mode: "insensitive" } },
              { profiles: { some: { phone: { contains: search, mode: "insensitive" } } } },
            ],
          }
        : {}),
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
        take: 1,
      },
      orders: { select: { id: true, totalAmount: true, status: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 3 },
    },
    orderBy: { createdAt: "desc" },
    take: 80,
  });
}

async function getCustomerById(id) {
  return prisma.user.findFirst({
    where: {
      id: Number(id),
      role: { name: "CUSTOMER" },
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
          id: true,
          phone: true,
          address: true,
          isDefault: true,
        },
        orderBy: { isDefault: "desc" },
      },
    },
  });
}

async function createCustomer({ fullName, email, phone, address, status, password }) {
  const customerRole = await prisma.role.findUnique({
    where: { name: ROLES.CUSTOMER },
    select: { id: true },
  });

  if (!customerRole) {
    throw { status: 500, message: "Customer role is missing", code: "ROLE_NOT_FOUND" };
  }

  return prisma.user.create({
    data: {
      fullName: String(fullName).trim(),
      email: String(email).trim().toLowerCase(),
      password,
      status,
      roleId: customerRole.id,
      profiles: {
        create: [{
          phone: phone ? String(phone).trim() : null,
          address: address ? String(address).trim() : null,
          isDefault: true,
        }],
      },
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
        take: 1,
      },
    },
  });
}

async function updateCustomer(id, payload = {}) {
  const current = await getCustomerById(id);
  if (!current) return null;

  return prisma.$transaction(async (tx) => {
    const data = {};
    if (payload.fullName !== undefined) data.fullName = String(payload.fullName).trim();
    if (payload.email !== undefined) data.email = String(payload.email).trim().toLowerCase();
    if (payload.status !== undefined) data.status = payload.status;

    if (Object.keys(data).length) {
      await tx.user.update({
        where: { id: Number(id) },
        data,
      });
    }

    const currentProfile = current.profiles?.[0];
    const profileData = {};
    if (payload.phone !== undefined) profileData.phone = payload.phone ? String(payload.phone).trim() : null;
    if (payload.address !== undefined) profileData.address = payload.address ? String(payload.address).trim() : null;

    if (Object.keys(profileData).length) {
      if (currentProfile?.id) {
        await tx.profile.update({
          where: { id: currentProfile.id },
          data: profileData,
        });
      } else {
        await tx.profile.create({
          data: {
            userId: Number(id),
            ...profileData,
            isDefault: true,
          },
        });
      }
    }

    return tx.user.findUnique({
      where: { id: Number(id) },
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
          take: 1,
        },
      },
    });
  });
}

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

async function listCustomerTickets({ branchIds, status, type, includeUnassigned = false }) {
  const branchScopeWhere = branchIds
    ? includeUnassigned
      ? {
          OR: [
            { branchId: { in: branchIds } },
            { branchId: null },
          ],
        }
      : { branchId: { in: branchIds } }
    : {};

  const tickets = await prisma.customerTicket.findMany({
    where: {
      ...branchScopeWhere,
      ...(status ? { status } : {}),
      ...(type ? { type } : {}),
    },
    select: CUSTOMER_TICKET_WORKBENCH_SELECT,
    orderBy: { createdAt: "desc" },
    take: 100,
  }).then((tickets) => tickets.map(normalizeTicketCustomer));

  return tickets;
}

async function createCustomerTicket({ customerId, branchId, orderId, posOrderId, productId, type, subject, message }) {
  return prisma.$transaction(async (tx) => {
    let effectiveBranchId = branchId ? Number(branchId) : null;

    if (!effectiveBranchId && orderId) {
      const order = await tx.order.findUnique({ where: { id: Number(orderId) }, select: { branchId: true } });
      effectiveBranchId = order?.branchId || null;
    }

    if (!effectiveBranchId && posOrderId) {
      const order = await tx.posOrder.findUnique({ where: { id: Number(posOrderId) }, select: { branchId: true } });
      effectiveBranchId = order?.branchId || null;
    }

    const ticket = await tx.customerTicket.create({
      data: {
        customerId: customerId ? Number(customerId) : null,
        branchId: effectiveBranchId,
        orderId: orderId ? Number(orderId) : null,
        posOrderId: posOrderId ? Number(posOrderId) : null,
        productId: productId ? Number(productId) : null,
        type,
        subject,
        message,
        ...(customerId ? { history: { create: { toStatus: "OPEN", changedBy: Number(customerId), note: message } } } : {}),
      },
      select: {
        id: true,
        type: true,
        status: true,
        subject: true,
        message: true,
        createdAt: true,
        branch: { select: { id: true, name: true } },
        customer: { select: CUSTOMER_CONTACT_SELECT },
        product: { select: { id: true, name: true, sku: true } },
      },
    });

    await notifyRole(tx, {
      roleName: ROLES.CUSTOMER_SERVICE_STAFF,
      branchId: ticket.branch?.id,
      title: `Customer ticket #${ticket.id}`,
      message: `${ticket.customer?.fullName || ticket.customer?.email || "Customer"} sent ${ticket.type}: ${ticket.subject}`,
    });

    return normalizeTicketCustomer(ticket);
  });
}

async function updateCustomerTicketStatus(id, { status, actorId, resolution }) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.customerTicket.findUnique({
      where: { id: Number(id) },
      select: {
        id: true,
        customerId: true,
        branchId: true,
        type: true,
        status: true,
        subject: true,
      },
    });

    if (!current) return null;

    const updated = await tx.customerTicket.update({
      where: { id: current.id },
      data: {
        status,
        assignedServiceId: ["SERVICE_REVIEWING", "WAITING_CUSTOMER"].includes(status) ? Number(actorId) : undefined,
        assignedTechId: status === "TECH_REVIEWING" ? Number(actorId) : undefined,
        resolvedBy: ["RESOLVED", "CLOSED", "CANCELLED"].includes(status) ? Number(actorId) : null,
        resolvedAt: ["RESOLVED", "CLOSED", "CANCELLED"].includes(status) ? new Date() : null,
        resolution: resolution || undefined,
      },
      select: CUSTOMER_TICKET_WORKBENCH_SELECT,
    });

    if (current.status !== status) {
      await tx.customerTicketHistory.create({
        data: { ticketId: current.id, fromStatus: current.status, toStatus: status, changedBy: Number(actorId), note: resolution || null },
      });
    }

    if (status === "ESCALATED_TO_TECH" || status === "TECH_REVIEWING") {
      await notifyRole(tx, {
        roleName: ROLES.TECHNICAL_STAFF,
        branchId: current.branchId,
        title: `Ticket needs tech #${current.id}`,
        message: `${current.subject} needs technical review.`,
      });
    }

    if (["RESOLVED", "CLOSED"].includes(status) && current.customerId) {
      await notifyUsers(tx, [{ id: current.customerId }], {
        title: `Ticket #${current.id} updated`,
        message: resolution || `Your support request has been marked ${status}.`,
      });
    }

    return normalizeTicketCustomer(updated);
  });
}

export {
  createCustomer,
  createCustomerTicket,
  getCustomerById,
  getCustomerCareHistory,
  getPosOrderForCustomerTicket,
  listCustomers,
  listCustomerTickets,
  updateCustomer,
  updateCustomerTicketStatus,
};
