import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";
import { normalizeOrderCustomer } from "@/modules/customer-care/repository/customer-care.normalizers.js";
import {
  CUSTOMER_CONTACT_SELECT,
  ONLINE_ORDER_WORKBENCH_SELECT,
} from "@/modules/customer-care/repository/customer-care.selectors.js";
import { splitShippingAddress } from "@/modules/customer-care/repository/customer-care.normalizers.js";
import {
  notifyRole,
  notifyUsers,
} from "@/shared/notifications/operational-notification.repository.js";
import {
  releaseOrderAllocationsForBranchChange,
  settleOrderAllocations,
} from "@/modules/inventory/repository/inventory-order-allocation.repository.js";
import { settleCodPaymentOnDelivery } from "@/modules/payment/service/cod-payment.service.js";

async function listOnlineOrders({ branchIds, status }) {
  return prisma.order.findMany({
    where: {
      ...(branchIds ? { branchId: { in: branchIds } } : {}),
      ...(status ? { status } : {}),
    },
    select: ONLINE_ORDER_WORKBENCH_SELECT,
    orderBy: { createdAt: "desc" },
    take: 80,
  }).then((orders) => orders.map(normalizeOrderCustomer));
}

async function updateOnlineOrderDetails(id, payload = {}) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.order.findUnique({
      where: { id: Number(id) },
      select: {
        id: true,
        customerId: true,
        branchId: true,
        status: true,
        shippingAddress: true,
        customer: { select: CUSTOMER_CONTACT_SELECT },
      },
    });

    if (!current) return null;

    const currentShipping = splitShippingAddress(current.shippingAddress);
    const nextName = payload.customerName ?? current.customer?.fullName ?? currentShipping.name;
    const nextPhone = payload.customerPhone ?? current.customer?.profiles?.[0]?.phone ?? currentShipping.phone;
    const nextEmail = payload.customerEmail ?? current.customer?.email ?? currentShipping.email;
    const nextAddress = payload.shippingAddressLine ?? currentShipping.address;
    const nextShippingAddress = [nextName, nextPhone, nextEmail, nextAddress].filter(Boolean).join(" | ");

    if (payload.branchId !== undefined && Number(payload.branchId) !== Number(current.branchId)) {
      if (!["PENDING_CONFIRMATION", "CONFIRMED"].includes(current.status)) {
        throw { status: 409, code: "ORDER_BRANCH_CHANGE_TOO_LATE", message: "Cannot change branch after warehouse processing has started" };
      }
      const destinationBranch = await tx.branch.findFirst({
        where: { id: Number(payload.branchId), status: "ACTIVE" },
        select: { id: true },
      });
      if (!destinationBranch) {
        throw { status: 400, code: "ORDER_DESTINATION_BRANCH_INVALID", message: "Destination branch is not active" };
      }
      await releaseOrderAllocationsForBranchChange(tx, current.id, `Order moved from branch ${current.branchId} to ${Number(payload.branchId)}`);
    }

    await tx.order.update({
      where: { id: Number(id) },
      data: {
        ...(nextShippingAddress ? { shippingAddress: nextShippingAddress } : {}),
        ...(payload.note !== undefined ? { note: payload.note || null } : {}),
        ...(payload.branchId !== undefined ? { branchId: Number(payload.branchId) } : {}),
      },
    });

    return tx.order.findUnique({
      where: { id: Number(id) },
      select: ONLINE_ORDER_WORKBENCH_SELECT,
      }).then(normalizeOrderCustomer);
  });
}

async function updateOnlineOrderStatus(id, { status, actorId, shipping, payload = {} }) {
  const dateFields = {
    CONFIRMED: "confirmedAt",
    READY_TO_SHIP: "packedAt",
    SHIPPING: "shippedAt",
    DELIVERED: "deliveredAt",
    CANCELLED: "cancelledAt",
  };

  const updatedOrderId = await prisma.$transaction(async (tx) => {
    const current = await tx.order.findUnique({
      where: { id: Number(id) },
      select: {
        id: true,
        status: true,
        branchId: true,
        customerId: true,
        branch: { select: { name: true } },
      },
    });
    if (!current) return null;

    if (status === "CANCELLED") await settleOrderAllocations(tx, current.id, "RELEASE", "Online order cancelled");

    const changedAt = new Date();
    const data = {
      status,
      assignedStaffId: Number(actorId),
      ...(dateFields[status] ? { [dateFields[status]]: changedAt } : {}),
      ...(shipping ? {
        shippingProvider: shipping.shippingProvider,
        shippingOrderCode: shipping.shippingOrderCode,
        trackingUrl: shipping.trackingUrl,
        trackingNumber: shipping.shippingOrderCode,
      } : {}),
      ...(status === "DELIVERY_FAILED" ? {
        deliveryFailureReason: payload.failureReason,
        outboundShippingCost: Number(payload.outboundShippingCost || 0),
        returnShippingCost: Number(payload.returnShippingCost || 0),
      } : {}),
      ...(status === "DEPOSIT_REVIEW" ? { depositStatus: "REVIEW_REQUIRED" } : {}),
      ...(current.status === "DEPOSIT_REVIEW" && status === "CANCELLED" ? {
        depositForfeitedAmount: Number(payload.depositForfeitedAmount || 0),
        depositRefundedAmount: Number(payload.depositRefundedAmount || 0),
        depositDecisionBy: Number(actorId),
        depositDecisionNote: payload.decisionNote,
        depositStatus: Number(payload.depositRefundedAmount || 0) === 0
          ? "FORFEITED"
          : Number(payload.depositForfeitedAmount || 0) === 0 ? "REFUNDED" : "PARTIALLY_REFUNDED",
      } : {}),
    };

    await tx.order.update({ where: { id: Number(id) }, data });
    if (current.status === "DEPOSIT_REVIEW" && status === "CANCELLED") {
      const refundAmount = Number(payload.depositRefundedAmount || 0);
      await tx.payment.updateMany({
        where: { orderId: current.id, purpose: "COD_DEPOSIT", status: { in: ["SUCCEEDED", "PARTIALLY_REFUNDED"] } },
        data: { status: refundAmount === 0 ? "SUCCEEDED" : Number(payload.depositForfeitedAmount || 0) === 0 ? "REFUNDED" : "PARTIALLY_REFUNDED" },
      });
    }
    if (status === "DELIVERED") await settleCodPaymentOnDelivery(tx, current.id, changedAt);
    await tx.orderStatusHistory.create({
      data: {
        orderId: Number(id),
        oldStatus: current.status,
        newStatus: status,
        changedBy: Number(actorId),
      },
    });

    if (status === "PREPARING") {
      await notifyRole(tx, {
        roleName: ROLES.WAREHOUSE_STAFF,
        branchId: current.branchId,
        title: `Online order #${current.id} cần lấy hàng`,
        message: `Service đã chuyển đơn tại ${current.branch?.name || "chi nhánh"} sang ${status}. Warehouse cần xác nhận tồn và xuất hàng.`,
        actionUrl: "/staff/warehouse-staff?section=outboundQueue&queue=orders",
      });
    }

    if (status === "SHIPPING") {
      await notifyUsers(tx, [{ id: current.customerId }], {
        title: `Đơn hàng #${current.id} đang giao`,
        message: "Đơn hàng của bạn đã được bàn giao để vận chuyển.",
      });
    }

    if (status === "DELIVERED") {
      await notifyUsers(tx, [{ id: current.customerId }], {
        title: `Đơn hàng #${current.id} đã hoàn tất`,
        message: "Cảm ơn bạn đã mua hàng. Bạn có thể gửi phản hồi hoặc yêu cầu hỗ trợ nếu cần.",
      });
    }

    if (status === "CANCELLED") {
      await notifyUsers(tx, [{ id: current.customerId }], {
        title: `Đơn hàng #${current.id} đã hủy`,
        message: "Đơn hàng đã được hủy. Vui lòng liên hệ chăm sóc khách hàng nếu cần hỗ trợ thêm.",
      });
    }

    return current.id;
  });

  if (!updatedOrderId) return null;
  const updated = await prisma.order.findUnique({
    where: { id: updatedOrderId },
    select: ONLINE_ORDER_WORKBENCH_SELECT,
  });
  return normalizeOrderCustomer(updated);
}

export {
  listOnlineOrders,
  updateOnlineOrderDetails,
  updateOnlineOrderStatus,
};
