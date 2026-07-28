import prisma from "@/config/prisma.js";

async function listProcurementApprovalHistory({
  branchIds,
  limit = 50,
}) {
  const items = await prisma.procurementRequest.findMany({
    where: branchIds
      ? { warehouse: { branchId: { in: branchIds } } }
      : {},
    select: {
      id: true,
      status: true,
      note: true,
      createdAt: true,
      supervisorApprovedAt: true,
      opsReviewedAt: true,
      bodApprovedAt: true,
      completedAt: true,
      warehouse: {
        select: {
          id: true,
          name: true,
          branch: { select: { id: true, name: true } },
        },
      },
      supplier: { select: { id: true, name: true } },
      requester: { select: { id: true, fullName: true } },
      supervisorApprover: {
        select: { id: true, fullName: true },
      },
      opsReviewer: { select: { id: true, fullName: true } },
      bodApprover: { select: { id: true, fullName: true } },
      importReceipt: { select: { id: true, createdAt: true } },
    },
    orderBy: { createdAt: "desc" },
    take: Number(limit),
  });

  return items.map((item) => ({
    ...item,
    approvalHistory: [
      {
        step: "REQUESTED",
        at: item.createdAt,
        by: item.requester,
      },
      item.supervisorApprovedAt
        ? {
            step: "SUPERVISOR_APPROVED",
            at: item.supervisorApprovedAt,
            by: item.supervisorApprover,
          }
        : null,
      item.opsReviewedAt
        ? {
            step: "OPS_REVIEWED",
            at: item.opsReviewedAt,
            by: item.opsReviewer,
          }
        : null,
      item.bodApprovedAt
        ? {
            step: "BOD_APPROVED",
            at: item.bodApprovedAt,
            by: item.bodApprover,
          }
        : null,
      item.completedAt
        ? {
            step: "COMPLETED",
            at: item.completedAt,
            by: item.requester,
            importReceipt: item.importReceipt,
          }
        : null,
    ].filter(Boolean),
  }));
}

export { listProcurementApprovalHistory };
