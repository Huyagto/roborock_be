import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";
import { notifyRole, notifyUsers } from "@/modules/workbench/repository/workbench-shared.repository.js";

async function escalateFaultyProductToBod({ faultyProductId, actorId, note }) {
  return prisma.$transaction(async (tx) => {
    const faultyProduct = await tx.faultyProduct.findUnique({
      where: { id: Number(faultyProductId) },
      select: {
        id: true,
        quantity: true,
        reason: true,
        status: true,
        createdAt: true,
        warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
        product: { select: { id: true, name: true, sku: true } },
        reporter: { select: { id: true, fullName: true } },
      },
    });

    if (!faultyProduct) return null;

    await notifyRole(tx, {
      roleName: ROLES.BOD,
      title: `Faulty stock escalation #${faultyProduct.id}`,
      message: [
        `${faultyProduct.product?.name || "Sản phẩm"} (${faultyProduct.product?.sku || "-"}) cần quyết định xử lý từ BOD.`,
        `Chi nhánh: ${faultyProduct.warehouse?.branch?.name || "-"}`,
        `Kho: ${faultyProduct.warehouse?.name || "-"}`,
        `Số lượng: ${faultyProduct.quantity || 0}`,
        `Trạng thái: ${faultyProduct.status || "-"}`,
        `Lý do: ${faultyProduct.reason || "-"}`,
        note || "",
      ].filter(Boolean).join("\n"),
    });

    if (actorId) {
      await notifyUsers(tx, [{ id: Number(actorId) }], {
        title: `Đã gửi escalation hàng lỗi #${faultyProduct.id}`,
        message: `Yêu cầu xử lý case hàng lỗi đã được gửi lên BOD.`,
      });
    }

    return {
      ...faultyProduct,
      escalatedAt: new Date().toISOString(),
      escalationNote: note || "",
    };
  });
}

export { escalateFaultyProductToBod };
