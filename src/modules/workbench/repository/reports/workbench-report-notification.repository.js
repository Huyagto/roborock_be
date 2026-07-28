import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";
import { notifyRole } from "@/modules/workbench/repository/workbench-shared.repository.js";

async function sendBranchReport({ branchId, summary, note }) {
  return prisma.$transaction(async (tx) => {
    const branch = await tx.branch.findUnique({
      where: { id: Number(branchId) },
      select: { id: true, name: true },
    });

    if (!branch) return null;

    await notifyRole(tx, {
      roleName: ROLES.OPERATIONS_MANAGER,
      title: `Báo cáo chi nhánh ${branch.name}`,
      message: [
        `Supervisor đã gửi báo cáo từ ${branch.name}.`,
        `Doanh thu POS: ${summary.posRevenue}`,
        `Doanh thu online: ${summary.onlineRevenue}`,
        `Đơn tại quầy: ${summary.posOrders}`,
        `Đơn online: ${summary.onlineOrders}`,
        `Hàng lỗi: ${summary.faultyProducts}`,
        note || "",
      ].filter(Boolean).join("\n"),
    });

    await notifyRole(tx, {
      roleName: ROLES.BOD,
      title: `BOD branch report ${branch.name}`,
      message: [
        `Branch report from ${branch.name} is ready for executive review.`,
        `POS revenue: ${summary.posRevenue}`,
        `Online revenue: ${summary.onlineRevenue}`,
        `POS orders: ${summary.posOrders}`,
        `Online orders: ${summary.onlineOrders}`,
        `Faulty products: ${summary.faultyProducts}`,
        note || "",
      ].filter(Boolean).join("\n"),
    });

    return {
      branch,
      sentAt: new Date().toISOString(),
      note: note || "",
      summary,
    };
  });
}

export { sendBranchReport };
