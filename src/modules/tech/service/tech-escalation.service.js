import prisma from "@/config/prisma.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import { ROLES } from "@/shared/constants/roles.js";
import { normalizeString } from "./tech-diagnostic.helpers.js";
import { findScopedFaultyProduct } from "./tech-scope.service.js";

const BRANCH_SCOPED_TECH_TARGETS = new Set([
  ROLES.STORE_SUPERVISOR,
  ROLES.TECHNICAL_STAFF,
]);

async function escalateCase(userId, payload) {
  const { faultyProductId, note } = payload;
  const targetRole = ROLES.STORE_SUPERVISOR;

  const { faultyProduct } = await findScopedFaultyProduct(userId, faultyProductId);
  const branchId = faultyProduct.warehouse?.branch?.id ? Number(faultyProduct.warehouse.branch.id) : null;

  const targetUsers = await prisma.user.findMany({
    where: {
      status: "ACTIVE",
      role: { name: targetRole },
      ...(branchId && BRANCH_SCOPED_TECH_TARGETS.has(targetRole)
        ? {
            OR: [
              { branchStaffs: { some: { branchId } } },
              { managedBranches: { some: { id: branchId } } },
            ],
          }
        : {}),
    },
    select: { id: true },
  });

  if (targetUsers.length) {
    await prisma.notification.createMany({
      data: targetUsers.map((user) => ({
        userId: user.id,
        title: `Yêu cầu xử lý hàng lỗi #${faultyProduct.id}`,
        message: [
          `Sản phẩm: ${faultyProduct.product?.name || "-"}`,
          `Chi nhánh: ${faultyProduct.warehouse?.branch?.name || "-"}`,
          `Lý do: ${faultyProduct.reason || "-"}`,
          normalizeString(note),
        ].filter(Boolean).join("\n"),
      })),
    });
  }

  await recordAudit({
    userId,
    module: "tech",
    action: "case.escalate",
    description: `Escalated faulty product #${faultyProduct.id} to ${targetRole}`,
    newValue: {
      faultyProductId: faultyProduct.id,
      targetRole,
      note: normalizeString(note) || null,
    },
  });

  return {
    faultyProductId: faultyProduct.id,
    targetRole,
    notifiedCount: targetUsers.length,
  };
}

export { escalateCase };
