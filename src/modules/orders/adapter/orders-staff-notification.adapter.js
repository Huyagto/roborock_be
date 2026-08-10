import { ROLES } from "@/shared/constants/roles.js";

function toNumber(value) {
  return value == null ? 0 : Number(value);
}

async function findOrderStaffRecipients(db, branchId) {
  const branchScopedStaff = await db.user.findMany({
    where: {
      status: "ACTIVE",
      role: { name: ROLES.CUSTOMER_SERVICE_STAFF },
      branchStaffs: { some: { branchId: Number(branchId) } },
    },
    select: { id: true },
  });

  if (branchScopedStaff.length) return branchScopedStaff;

  return db.user.findMany({
    where: {
      status: "ACTIVE",
      role: { name: ROLES.CUSTOMER_SERVICE_STAFF },
    },
    select: { id: true },
  });
}

async function notifyStaffAboutCreatedOrder({ db, order }) {
  const recipients = await findOrderStaffRecipients(db, order.branchId);
  if (!recipients.length) return;

  await db.notification.createMany({
    data: recipients.map((recipient) => ({
      userId: recipient.id,
      title: `Đơn online mới #${order.id}`,
      message: [
        `${order.customer?.fullName || order.customer?.email || "Khách hàng"} vừa tạo đơn online`,
        `Chi nhánh: ${order.branch?.name || "Chưa xác định"}`,
        `Tổng tiền: ${new Intl.NumberFormat("vi-VN").format(toNumber(order.totalAmount))} đ`,
      ].join(" • "),
      entityType: "ORDER",
      entityId: order.id,
      actionUrl: "/staff/service-staff?section=onlineOrders",
    })),
  });
}

export {
  findOrderStaffRecipients,
  notifyStaffAboutCreatedOrder,
};
