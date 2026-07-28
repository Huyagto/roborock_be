import { ROLES } from "@/shared/constants/roles.js";
import { toNumber } from "@/modules/client/service/client-service.helpers.js";

async function findServiceStaffRecipients(tx, branchId) {
  const branchScopedStaff = await tx.user.findMany({
    where: {
      status: "ACTIVE",
      role: { name: ROLES.CUSTOMER_SERVICE_STAFF },
      branchStaffs: { some: { branchId: Number(branchId) } },
    },
    select: { id: true },
  });

  if (branchScopedStaff.length) return branchScopedStaff;

  return tx.user.findMany({
    where: {
      status: "ACTIVE",
      role: { name: ROLES.CUSTOMER_SERVICE_STAFF },
    },
    select: { id: true },
  });
}

async function notifyServiceStaffForOnlineOrder(tx, order) {
  const recipients = await findServiceStaffRecipients(tx, order.branchId);
  if (!recipients.length) return;

  await tx.notification.createMany({
    data: recipients.map((recipient) => ({
      userId: recipient.id,
      title: `Đơn online mới #${order.id}`,
      message: [
        `${order.customer?.fullName || order.customer?.email || "Khách hàng"} vừa tạo đơn online`,
        `Chi nhánh: ${order.branch?.name || "Chưa xác định"}`,
        `Tổng tiền: ${new Intl.NumberFormat("vi-VN").format(toNumber(order.totalAmount))} đ`,
      ].join(" • "),
    })),
  });
}

export { findServiceStaffRecipients, notifyServiceStaffForOnlineOrder };

