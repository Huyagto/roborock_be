import { ROLES } from "@/shared/constants/roles.js";
import { supportIntegrations } from "../../ports/support-integrations.ports.js";
import * as repository from "../../repository/support-ticket.repository.js";
import {
  CUSTOMER_TICKET_SOURCES,
  TECHNICAL_ELIGIBLE_STATUSES,
  TECHNICAL_TICKET_TYPES,
} from "../../domain/support-ticket.constants.js";
import { deriveAiSuggestedDepartment } from "../support-assistant.service.js";

function isMissingCustomerTicketAiColumnError(error) {
  const message = String(error?.message || "");
  return message.includes("customer_tickets")
    && (message.includes("column `source") || message.includes("column `metadata"));
}

async function createCustomerTicketRecord(customerId, payload, options = {}) {
  const type = String(payload.type || "GENERAL").toUpperCase();
  const isTechnicalTicket = TECHNICAL_TICKET_TYPES.has(type);
  const source = String(options.source || CUSTOMER_TICKET_SOURCES.CUSTOMER_FORM).trim();

  if (isTechnicalTicket && !payload.orderId) {
    throw {
      status: 400,
      code: "ORDER_REQUIRED",
      message: "Vui lòng chọn đơn hàng đã mua để tạo báo lỗi hoặc yêu cầu bảo hành.",
    };
  }

  if (isTechnicalTicket && !payload.productId) {
    throw {
      status: 400,
      code: "PRODUCT_REQUIRED",
      message: "Vui lòng chọn sản phẩm cần báo lỗi hoặc yêu cầu bảo hành.",
    };
  }

  let branchId = payload.branchId ? Number(payload.branchId) : null;
  let linkedOrder = null;
  let linkedProduct = null;

  if (payload.orderId) {
    linkedOrder = await repository.findCustomerOrderForTicket({
      orderId: payload.orderId,
      customerId,
    });

    if (!linkedOrder) {
      throw {
        status: 404,
        code: "ORDER_NOT_FOUND",
        message: "Order not found",
      };
    }
    branchId = linkedOrder.branchId;

    if (
      isTechnicalTicket &&
      !TECHNICAL_ELIGIBLE_STATUSES.has(String(linkedOrder.status || "").toUpperCase())
    ) {
      throw {
        status: 400,
        code: "ORDER_NOT_DELIVERED",
        message: "Chỉ có thể báo lỗi hoặc yêu cầu bảo hành sau khi đơn hàng đã giao thành công.",
      };
    }
  }

  const shouldInferNearestBranch =
    !branchId &&
    !linkedOrder &&
    !payload.orderId &&
    !payload.productId &&
    !isTechnicalTicket;

  if (shouldInferNearestBranch) {
    const nearestBranch =
      await supportIntegrations.resolveNearestBranchForCustomerTicket(
        customerId,
      );
    branchId = nearestBranch?.id ? Number(nearestBranch.id) : null;
  }

  if (linkedOrder && payload.productId) {
    const purchasedProduct = linkedOrder.items.find(
      (item) => Number(item.productId) === Number(payload.productId),
    );
    if (!purchasedProduct) {
      throw {
        status: 400,
        code: "PRODUCT_NOT_IN_ORDER",
        message: "Selected product does not belong to this order",
      };
    }
    linkedProduct = purchasedProduct.product;
  } else if (payload.productId) {
    linkedProduct = await repository.findProductForTicket(
      payload.productId,
    );
    if (!linkedProduct) {
      throw {
        status: 404,
        code: "PRODUCT_NOT_FOUND",
        message: "Product not found",
      };
    }
  }

  const aiSuggestedDepartment =
    options.aiSuggestedDepartment === ROLES.TECHNICAL_STAFF
      ? ROLES.TECHNICAL_STAFF
      : deriveAiSuggestedDepartment(type, {
          orderId: payload.orderId ? Number(payload.orderId) : null,
          productId: payload.productId ? Number(payload.productId) : null,
        });
  const metadata = {
    ...(options.metadata && typeof options.metadata === "object" ? options.metadata : {}),
    currentDepartment: ROLES.CUSTOMER_SERVICE_STAFF,
    targetDepartment: ROLES.CUSTOMER_SERVICE_STAFF,
    aiSuggestedDepartment: aiSuggestedDepartment || null,
  };

  const baseCreateData = {
    type,
    status: "OPEN",
    subject: payload.subject,
    message: payload.message,
    customer: { connect: { id: Number(customerId) } },
    history: { create: { toStatus: "OPEN", changedBy: Number(customerId), note: payload.message } },
    ...(branchId ? { branch: { connect: { id: Number(branchId) } } } : {}),
    ...(payload.orderId ? { order: { connect: { id: Number(payload.orderId) } } } : {}),
    ...(payload.productId ? { product: { connect: { id: Number(payload.productId) } } } : {}),
  };

  let ticket;
  try {
    ticket = await repository.createCustomerTicketRecord(
      {
        ...baseCreateData,
        source,
        metadata,
      },
      { includeAiFields: true },
    );
  } catch (error) {
    if (!isMissingCustomerTicketAiColumnError(error)) {
      throw error;
    }

    ticket = await repository.createCustomerTicketRecord(
      baseCreateData,
      { includeAiFields: false },
    );
  }

  try {
    await repository.notifyServiceStaffForTicket(ticket, branchId);
  } catch (notificationError) {
    console.error("Failed to notify service staff for customer ticket:", notificationError?.message || notificationError);
  }

  return ticket;
}

async function createCustomerTicket(customerId, payload) {
  return createCustomerTicketRecord(customerId, payload, {
    source: CUSTOMER_TICKET_SOURCES.CUSTOMER_FORM,
  });
}

export { createCustomerTicket, createCustomerTicketRecord };
