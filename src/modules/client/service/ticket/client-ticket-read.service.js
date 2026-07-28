import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";
import { listCustomerTicketAttachments } from "./client-ticket-attachment.service.js";

async function listCustomerTickets(customerId, query = {}) {
  const page = Math.max(1, Number(query.page || 1));
  const limit = Math.min(50, Math.max(1, Number(query.limit || 20)));
  const [tickets, cases] = await Promise.all([
    prisma.customerTicket.findMany({
      where: { customerId: Number(customerId) },
      include: {
        branch: { select: { id: true, name: true } }, order: { select: { id: true, code: true, deliveredAt: true } }, posOrder: { select: { id: true, createdAt: true, status: true } },
        product: { select: { id: true, name: true, sku: true, thumbnail: true } }, assignedService: { select: { id: true, fullName: true } }, assignedTech: { select: { id: true, fullName: true } },
      },
    }),
    prisma.afterSalesCase.findMany({ where: { customerId: Number(customerId) } }),
  ]);
  const linkedTicketIds = new Set(cases.map((item) => Number(item.ticketId)).filter(Boolean));
  const productIds = [...new Set(cases.map((item) => Number(item.productId)).filter(Boolean))];
  const branchIds = [...new Set(cases.map((item) => Number(item.branchId)).filter(Boolean))];
  const orderIds = [...new Set(cases.map((item) => Number(item.orderId)).filter(Boolean))];
  const posOrderIds = [...new Set(cases.map((item) => Number(item.posOrderId)).filter(Boolean))];
  const [products, branches, orders, posOrders] = await Promise.all([
    prisma.product.findMany({ where: { id: { in: productIds } }, select: { id: true, name: true, sku: true, thumbnail: true } }),
    prisma.branch.findMany({ where: { id: { in: branchIds } }, select: { id: true, name: true } }),
    prisma.order.findMany({ where: { id: { in: orderIds } }, select: { id: true, code: true, deliveredAt: true } }),
    prisma.posOrder.findMany({ where: { id: { in: posOrderIds } }, select: { id: true, createdAt: true, status: true } }),
  ]);
  const productMap = new Map(products.map((item) => [item.id, item]));
  const branchMap = new Map(branches.map((item) => [item.id, item]));
  const orderMap = new Map(orders.map((item) => [item.id, item]));
  const posOrderMap = new Map(posOrders.map((item) => [item.id, item]));
  const isTechTicket = (ticket) => Boolean(
    ticket.assignedTechId
    || ["ESCALATED_TO_TECH", "TECH_REVIEWING"].includes(ticket.status)
    || ticket.metadata?.currentDepartment === ROLES.TECHNICAL_STAFF
    || ticket.metadata?.targetDepartment === ROLES.TECHNICAL_STAFF
  );
  let items = [
    ...tickets.filter((ticket) => !linkedTicketIds.has(ticket.id)).map((ticket) => ({
      ...ticket, reference: `ticket-${ticket.id}`, code: `TKT-${String(ticket.id).padStart(6, "0")}`, recordSource: "CUSTOMER_TICKET",
      tab: isTechTicket(ticket) ? "warranty" : "support", requestedAt: ticket.createdAt,
      posOrder: ticket.posOrder ? { ...ticket.posOrder, code: `POS-${ticket.posOrder.id}`, completedAt: ticket.posOrder.createdAt } : null,
    })),
    ...cases.map((item) => ({
      ...item, reference: `after-sales-${item.id}`, recordSource: "AFTER_SALES_CASE", tab: "warranty", subject: item.reason,
      message: item.reason, createdAt: item.requestedAt, resolvedAt: item.completedAt, product: productMap.get(item.productId) || null, branch: branchMap.get(item.branchId) || null,
      order: orderMap.get(item.orderId) || null,
      posOrder: posOrderMap.has(item.posOrderId) ? { ...posOrderMap.get(item.posOrderId), code: `POS-${item.posOrderId}`, completedAt: posOrderMap.get(item.posOrderId).createdAt } : null,
    })),
  ];
  if (query.tab) items = items.filter((item) => item.tab === query.tab);
  if (query.status) items = items.filter((item) => item.status === query.status || item.warrantyStatus === query.status);
  const search = String(query.search || "").trim().toLocaleLowerCase("vi");
  if (search) items = items.filter((item) => [item.code, item.subject, item.message, item.product?.name, item.product?.sku].some((value) => String(value || "").toLocaleLowerCase("vi").includes(search)));
  items.sort((a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime());
  const counts = {
    support: tickets.filter((ticket) => !linkedTicketIds.has(ticket.id) && !isTechTicket(ticket)).length,
    warranty: cases.length + tickets.filter((ticket) => !linkedTicketIds.has(ticket.id) && isTechTicket(ticket)).length,
  };
  const total = items.length;
  return { items: items.slice((page - 1) * limit, page * limit), pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) }, counts };
}

async function getCustomerTicketDetail(customerId, reference) {
  const value = String(reference || "");
  const match = value.match(/^(ticket|after-sales)-(\d+)$/);
  if (!match) throw { status: 404, code: "TICKET_NOT_FOUND", message: "Customer ticket not found" };
  const id = Number(match[2]);
  if (match[1] === "ticket") {
    const ticket = await prisma.customerTicket.findFirst({
      where: { id, customerId: Number(customerId) },
      include: {
        branch: { select: { id: true, name: true } }, order: { select: { id: true, code: true, deliveredAt: true } }, posOrder: { select: { id: true, createdAt: true, status: true } },
        product: { select: { id: true, name: true, sku: true, thumbnail: true } }, assignedService: { select: { id: true, fullName: true } }, assignedTech: { select: { id: true, fullName: true } },
        history: { orderBy: { createdAt: "asc" }, include: { actor: { select: { id: true, fullName: true } } } },
      },
    });
    if (!ticket) throw { status: 404, code: "TICKET_NOT_FOUND", message: "Customer ticket not found" };
    const attachments = await listCustomerTicketAttachments(customerId, id);
    return { ...ticket, reference: value, code: `TKT-${String(id).padStart(6, "0")}`, recordSource: "CUSTOMER_TICKET", posOrder: ticket.posOrder ? { ...ticket.posOrder, code: `POS-${ticket.posOrder.id}`, completedAt: ticket.posOrder.createdAt } : null, timeline: ticket.history, attachments };
  }
  const item = await prisma.afterSalesCase.findFirst({ where: { id, customerId: Number(customerId) }, include: { history: { orderBy: { createdAt: "asc" } }, evidence: { orderBy: { createdAt: "desc" } }, faultyProduct: true } });
  if (!item) throw { status: 404, code: "TICKET_NOT_FOUND", message: "Customer ticket not found" };
  const [product, branch, order, posOrder, staff] = await Promise.all([
    prisma.product.findUnique({ where: { id: item.productId }, select: { id: true, name: true, sku: true, thumbnail: true } }),
    prisma.branch.findUnique({ where: { id: item.branchId }, select: { id: true, name: true } }),
    item.orderId ? prisma.order.findUnique({ where: { id: item.orderId }, select: { id: true, code: true, deliveredAt: true } }) : null,
    item.posOrderId ? prisma.posOrder.findUnique({ where: { id: item.posOrderId }, select: { id: true, createdAt: true, status: true } }) : null,
    prisma.user.findMany({ where: { id: { in: [item.assignedServiceId, item.assignedTechId].filter(Boolean) } }, select: { id: true, fullName: true } }),
  ]);
  const staffMap = new Map(staff.map((user) => [user.id, user]));
  return { ...item, reference: value, recordSource: "AFTER_SALES_CASE", subject: item.reason, message: item.reason, createdAt: item.requestedAt, resolvedAt: item.completedAt, product, branch, order, posOrder: posOrder ? { ...posOrder, code: `POS-${posOrder.id}`, completedAt: posOrder.createdAt } : null, assignedService: staffMap.get(item.assignedServiceId) || null, assignedTech: staffMap.get(item.assignedTechId) || null, timeline: item.history };
}

export { getCustomerTicketDetail, listCustomerTickets };
