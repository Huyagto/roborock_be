import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";
import { normalizeTicketCustomer } from "@/modules/customer-care/repository/customer-care.normalizers.js";
import {
  CUSTOMER_CONTACT_SELECT,
  CUSTOMER_TICKET_WORKBENCH_SELECT,
} from "@/modules/customer-care/repository/customer-care.selectors.js";
import {
  notifyRole,
  notifyUsers,
} from "@/shared/notifications/operational-notification.repository.js";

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
  createCustomerTicket,
  listCustomerTickets,
  updateCustomerTicketStatus,
};
