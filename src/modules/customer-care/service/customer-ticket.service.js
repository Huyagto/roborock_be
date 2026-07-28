import * as repo from "@/modules/customer-care/repository/customer-care.repository.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import { ROLES } from "@/shared/constants/roles.js";
import {
  getRoleName,
  getScope,
} from "@/modules/customer-care/service/customer-care-scope.service.js";
import {
  assertRole,
  assertStatusTransition,
  filterTicketsForRole,
  getCustomerTicketBranchIds,
  getOnlineOrderBranchIds,
  normalizeTicket,
} from "@/modules/customer-care/domain/customer-care.policy.js";

async function listCustomerTickets(userId, query = {}) {
  const scope = await getScope(userId);
  const branchIds = getCustomerTicketBranchIds(scope);
  const roleName = getRoleName(scope);
  const items = await repo.listCustomerTickets({
    branchIds,
    status: query.status,
    type: query.type === "RETURN" ? "ORDER_SUPPORT" : query.type,
    includeUnassigned: [ROLES.CUSTOMER_SERVICE_STAFF, ROLES.STORE_SUPERVISOR].includes(roleName),
  });
  return filterTicketsForRole(roleName, items.map(normalizeTicket));
}

async function createCustomerTicket(userId, payload) {
  const scope = await getScope(userId);
  const { branchIds } = scope;
  const ticketBranchIds = payload.orderId && !payload.posOrderId ? getOnlineOrderBranchIds(scope) : branchIds;
  assertRole(
    getRoleName(scope),
    [ROLES.CUSTOMER_SERVICE_STAFF, ROLES.POS_STAFF, ROLES.TECHNICAL_STAFF, ROLES.STORE_SUPERVISOR],
    "Only branch staff can create customer tickets from workbench",
  );

  if (payload.branchId && ticketBranchIds !== null && !ticketBranchIds.includes(Number(payload.branchId))) {
    throw { status: 403, message: "Branch is outside your scope", code: "PERMISSION_DENIED" };
  }

  if (payload.orderId && !payload.posOrderId) {
    const orders = await repo.listOnlineOrders({ branchIds: ticketBranchIds, status: undefined });
    const onlineOrder = orders.find((order) => Number(order.id) === Number(payload.orderId));
    if (!onlineOrder) {
      throw { status: 404, message: "Khong tim thay don online", code: "RESOURCE_NOT_FOUND" };
    }
    if (onlineOrder.status !== "DELIVERED") {
      throw { status: 400, message: "Chi tao doi tra hoac bao hanh cho don online da giao hoan tat", code: "VALIDATION_ERROR" };
    }
    if (payload.customerId && Number(onlineOrder.customerId) !== Number(payload.customerId)) {
      throw { status: 400, message: "Don online khong thuoc khach hang da chon", code: "VALIDATION_ERROR" };
    }
    if (payload.orderItemId || payload.productId) {
      const orderItem = onlineOrder.items.find((item) => Number(item.id) === Number(payload.orderItemId));
      if (!orderItem || Number(orderItem.productId) !== Number(payload.productId)) {
        throw { status: 400, message: "San pham khong thuoc don online da chon", code: "VALIDATION_ERROR" };
      }
    }
  }

  let posTicketContext = null;
  if (payload.posOrderId) {
    const posOrder = await repo.getPosOrderForCustomerTicket(payload.posOrderId, payload.customerId);
    if (!posOrder) {
      throw { status: 404, message: "Khong tim thay don POS cua khach hang nay", code: "RESOURCE_NOT_FOUND" };
    }
    if (posOrder.status === "CANCELLED") {
      throw { status: 400, message: "Khong the tao yeu cau tu don POS da huy", code: "VALIDATION_ERROR" };
    }
    if (branchIds !== null && !branchIds.includes(Number(posOrder.branchId))) {
      throw { status: 403, message: "POS order branch is outside your scope", code: "PERMISSION_DENIED" };
    }

    const orderItem = posOrder.items.find((item) => Number(item.id) === Number(payload.orderItemId));
    if (!orderItem || Number(orderItem.productId) !== Number(payload.productId)) {
      throw { status: 400, message: "San pham khong thuoc don POS da chon", code: "VALIDATION_ERROR" };
    }
    posTicketContext = { posOrder, orderItem };
  }

  const requestedType = payload.type === "RETURN" ? "ORDER_SUPPORT" : payload.type;
  const subject = payload.subject?.trim()
    || (payload.type === "RETURN"
      ? "Đổi trả đơn hàng"
      : payload.type === "WARRANTY"
        ? "Yêu cầu bảo hành"
        : "Yêu cầu hỗ trợ khách hàng");
  const message = payload.message?.trim()
    || [payload.reason?.trim(), payload.note?.trim()].filter(Boolean).join("\n\n");
  const effectiveSubject = posTicketContext
    ? (payload.type === "RETURN" ? "Doi tra san pham" : "Yeu cau bao hanh")
    : subject;
  const effectiveMessage = posTicketContext
    ? [
        `Don POS: #${posTicketContext.posOrder.id}`,
        `San pham: ${posTicketContext.orderItem.product?.name || "-"}`,
        `SKU: ${posTicketContext.orderItem.product?.sku || "-"}`,
        `So luong da mua: ${posTicketContext.orderItem.quantity}`,
        "",
        "Ly do:",
        payload.reason?.trim() || "-",
      ].join("\n")
    : message;

  const created = await repo.createCustomerTicket({
    customerId: posTicketContext ? posTicketContext.posOrder.customerId : payload.customerId,
    branchId: posTicketContext ? posTicketContext.posOrder.branchId : payload.branchId,
    orderId: posTicketContext ? undefined : payload.orderId,
    posOrderId: posTicketContext ? posTicketContext.posOrder.id : payload.posOrderId,
    productId: posTicketContext ? posTicketContext.orderItem.productId : payload.productId,
    type: requestedType,
    subject: effectiveSubject,
    message: effectiveMessage,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "customer-ticket.create",
    description: `Created customer ticket #${created.id}`,
    newValue: { id: created.id, type: created.type, status: created.status },
  });

  return normalizeTicket(created);
}

async function updateCustomerTicketStatus(userId, id, payload) {
  const scope = await getScope(userId);
  const branchIds = getCustomerTicketBranchIds(scope);
  const roleName = getRoleName(scope);
  const tickets = await repo.listCustomerTickets({
    branchIds,
    status: undefined,
    type: undefined,
    includeUnassigned: [ROLES.CUSTOMER_SERVICE_STAFF, ROLES.STORE_SUPERVISOR].includes(roleName),
  });
  const visibleTickets = filterTicketsForRole(roleName, tickets.map(normalizeTicket));
  const existed = visibleTickets.find((item) => Number(item.id) === Number(id));

  if (!existed) throw { status: 404, message: "Customer ticket not found", code: "RESOURCE_NOT_FOUND" };

  if (["SERVICE_REVIEWING", "WAITING_CUSTOMER", "RESOLVED", "CLOSED", "CANCELLED"].includes(payload.status)) {
    assertRole(roleName, [ROLES.CUSTOMER_SERVICE_STAFF, ROLES.STORE_SUPERVISOR], "Only service or supervisor can update service ticket status");
  }

  if (["ESCALATED_TO_TECH", "TECH_REVIEWING"].includes(payload.status)) {
    assertRole(roleName, [ROLES.CUSTOMER_SERVICE_STAFF, ROLES.TECHNICAL_STAFF, ROLES.STORE_SUPERVISOR], "Only service, tech or supervisor can escalate technical tickets");
  }

  assertStatusTransition(existed.status, payload.status, {
    OPEN: ["SERVICE_REVIEWING", "ESCALATED_TO_TECH", "CANCELLED"],
    SERVICE_REVIEWING: ["ESCALATED_TO_TECH", "WAITING_CUSTOMER", "RESOLVED", "CANCELLED"],
    ESCALATED_TO_TECH: ["TECH_REVIEWING", "WAITING_CUSTOMER", "RESOLVED", "CANCELLED"],
    TECH_REVIEWING: ["WAITING_CUSTOMER", "RESOLVED", "CANCELLED"],
    WAITING_CUSTOMER: ["SERVICE_REVIEWING", "TECH_REVIEWING", "RESOLVED", "CANCELLED"],
    RESOLVED: ["CLOSED"],
  });

  const updated = await repo.updateCustomerTicketStatus(id, {
    status: payload.status,
    actorId: userId,
    resolution: payload.resolution,
  });

  await recordAudit({
    userId,
    module: "workbench",
    action: "customer-ticket.status.update",
    description: `Updated ticket #${id} from ${existed.status} to ${payload.status}`,
    oldValue: { status: existed.status },
    newValue: { status: payload.status, resolution: payload.resolution || null },
  });

  return updated;
}

export {
  createCustomerTicket,
  listCustomerTickets,
  updateCustomerTicketStatus,
};
