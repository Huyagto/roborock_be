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
import { settleOrderAllocations } from "@/modules/inventory/repository/inventory-order-allocation.repository.js";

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

    if (current.customerId && (payload.customerName !== undefined || payload.customerEmail !== undefined)) {
      await tx.user.update({
        where: { id: current.customerId },
        data: {
          ...(payload.customerName !== undefined ? { fullName: payload.customerName || null } : {}),
          ...(payload.customerEmail !== undefined ? { email: payload.customerEmail || null } : {}),
        },
      });
      if (payload.customerPhone !== undefined) {
        const defaultProfile = current.customer?.profiles?.[0];
        if (defaultProfile?.id) {
          await tx.profile.update({
            where: { id: defaultProfile.id },
            data: { phone: payload.customerPhone || null },
          });
        } else {
          await tx.profile.create({
            data: { userId: current.customerId, phone: payload.customerPhone || null, isDefault: true },
          });
        }
      }
    }

    if (current.customerId && payload.customerPhone !== undefined) {
      const currentProfileId = current.customer?.profiles?.[0]?.id;
      if (currentProfileId) {
        await tx.profile.update({
          where: { id: currentProfileId },
          data: { phone: payload.customerPhone || null },
        });
      } else {
        await tx.profile.create({
          data: {
            userId: current.customerId,
            phone: payload.customerPhone || null,
            isDefault: true,
          },
        });
      }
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

async function updateOnlineOrderStatus(id, { status, actorId, shipping }) {
  const dateFields = {
    CONFIRMED: "confirmedAt",
    READY_TO_SHIP: "packedAt",
    SHIPPING: "shippedAt",
    DELIVERED: "deliveredAt",
    CANCELLED: "cancelledAt",
  };

  return prisma.$transaction(async (tx) => {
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

    const data = {
      status,
      assignedStaffId: Number(actorId),
      ...(dateFields[status] ? { [dateFields[status]]: new Date() } : {}),
      ...(shipping ? {
        shippingProvider: shipping.shippingProvider,
        shippingOrderCode: shipping.shippingOrderCode,
        trackingUrl: shipping.trackingUrl,
        trackingNumber: shipping.shippingOrderCode,
      } : {}),
    };

    await tx.order.update({ where: { id: Number(id) }, data });
    await tx.orderStatusHistory.create({
      data: {
        orderId: Number(id),
        oldStatus: current.status,
        newStatus: status,
        changedBy: Number(actorId),
      },
    });

    const updated = await tx.order.findUnique({
      where: { id: Number(id) },
      select: ONLINE_ORDER_WORKBENCH_SELECT,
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

    return normalizeOrderCustomer(updated);
  });
}

export {
  listOnlineOrders,
  updateOnlineOrderDetails,
  updateOnlineOrderStatus,
};
