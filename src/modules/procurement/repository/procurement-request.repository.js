import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";
import {
  PROCUREMENT_ITEM_SELECT,
  PROCUREMENT_REQUEST_SELECT,
} from "@/modules/procurement/repository/procurement.selectors.js";
import {
  SUPPLIER_BASIC_SELECT,
  WAREHOUSE_WITH_BRANCH_SELECT,
} from "@/modules/inventory/repository/inventory.selectors.js";
import { notifyRole, notifyUsers } from "@/shared/notifications/operational-notification.repository.js";
import { OPERATIONAL_TRANSACTION_OPTIONS } from "@/shared/persistence/operational-transaction-options.js";

function getRequesterLabel(requester) {
  const name = String(requester?.fullName || "").trim();
  return !name || ["Warehouse", "Warehouse Staff"].includes(name)
    ? "Nhân viên kho"
    : name;
}

async function createProcurementRequest({ warehouseId, supplierId, requestedBy, note, items, status = "PENDING_SUPERVISOR_APPROVAL", actorId }) {
  return prisma.$transaction(async (tx) => {
    const request = await tx.procurementRequest.create({
      data: {
        warehouseId: Number(warehouseId),
        supplierId: supplierId ? Number(supplierId) : null,
        requestedBy: Number(requestedBy),
        status,
        note: note || null,
        supervisorApprovedBy: status === "SUPERVISOR_APPROVED" ? Number(actorId || requestedBy) : null,
        supervisorApprovedAt: status === "SUPERVISOR_APPROVED" ? new Date() : null,
        opsReviewedBy: ["OPS_REVIEWING", "WAITING_BOD_APPROVAL"].includes(status) ? Number(actorId || requestedBy) : null,
        opsReviewedAt: ["OPS_REVIEWING", "WAITING_BOD_APPROVAL"].includes(status) ? new Date() : null,
        items: {
          create: items.map((item) => ({
            productId: Number(item.productId),
            quantity: Number(item.quantity),
            estimatedImportPrice: Number(item.estimatedImportPrice || 0),
          })),
        },
      },
      select: {
        id: true,
        status: true,
        note: true,
        createdAt: true,
        warehouse: { select: WAREHOUSE_WITH_BRANCH_SELECT },
        supplier: { select: SUPPLIER_BASIC_SELECT },
        requester: { select: { id: true, fullName: true } },
        items: { select: PROCUREMENT_ITEM_SELECT },
      },
    });

    if (status === "PENDING_SUPERVISOR_APPROVAL") {
      await notifyRole(tx, {
        roleName: ROLES.STORE_SUPERVISOR,
        branchId: request.warehouse.branch.id,
        entityType: "PROCUREMENT_REQUEST",
        entityId: request.id,
        actionUrl: "/admin/supervisor?section=approvals&approval-view=branchApprovals&view=warehouse-approvals",
        title: `Yêu cầu nhập hàng #${request.id}`,
        message: `${getRequesterLabel(request.requester)} đã gửi yêu cầu nhập hàng cho ${request.warehouse.branch.name}. Cần quản lý chi nhánh phê duyệt.`,
      });
    }

    if (status === "SUPERVISOR_APPROVED") {
      await notifyRole(tx, {
        roleName: ROLES.OPERATIONS_MANAGER,
        entityType: "PROCUREMENT_REQUEST",
        entityId: request.id,
        actionUrl: "/admin/operations?section=transferHub",
        title: `Yêu cầu nhập hàng #${request.id} đã được quản lý chi nhánh duyệt`,
        message: `${request.warehouse.branch.name} cần bộ phận Vận hành xem xét yêu cầu bổ sung hàng.`,
      });
    }

    if (status === "WAITING_BOD_APPROVAL") {
      await notifyRole(tx, {
        roleName: ROLES.BOD,
        entityType: "PROCUREMENT_REQUEST",
        entityId: request.id,
        actionUrl: "/admin/bod?section=approvals&approval-view=procurement",
        title: `Yêu cầu nhập hàng #${request.id} cần Ban điều hành phê duyệt`,
        message: `Bộ phận Vận hành đã trình yêu cầu nhập hàng của ${request.warehouse.branch.name} lên Ban điều hành.`,
      });
    }

    await tx.auditLog.create({ data: { userId: Number(requestedBy), module: "procurement", action: "procurement.created", description: `Created procurement request #${request.id}`, newValue: { id: request.id, status: request.status, warehouseId: Number(warehouseId) } } });
    return request;
  });
}

async function updateProcurementRequestStatus(id, { status, actorId, items, sourcingSnapshot, sourcingDecision, sourcingJustification, shortageRequestIds, rejectionReason }) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.procurementRequest.findUnique({
      where: { id: Number(id) },
      include: {
        items: true,
        warehouse: { include: { branch: true } },
      },
    });

    if (!current) return null;

    const data = { status };
    if (status === "SUPERVISOR_APPROVED" || (status === "OPS_REVIEWING" && current.status === "PENDING_SUPERVISOR_APPROVAL")) {
      data.supervisorApprovedBy = Number(actorId);
      data.supervisorApprovedAt = new Date();
    }
    if ((status === "OPS_REVIEWING" && current.status !== "PENDING_SUPERVISOR_APPROVAL") || status === "WAITING_BOD_APPROVAL") {
      data.opsReviewedBy = Number(actorId);
      data.opsReviewedAt = new Date();
    }
    if (status === "WAITING_BOD_APPROVAL") {
      data.sourcingSnapshot = sourcingSnapshot;
      data.sourcingDecision = sourcingDecision;
      data.sourcingJustification = sourcingJustification;
      data.shortageRequestIds = shortageRequestIds;
      data.sourcedAt = new Date();
    }
    if (status === "BOD_APPROVED") {
      if (!current.supplierId) throw { status: 400, message: "Supplier is required before BOD approval", code: "VALIDATION_ERROR" };
      data.bodApprovedBy = Number(actorId);
      data.bodApprovedAt = new Date();
      await tx.purchaseOrder.upsert({
        where: { procurementRequestId: current.id },
        update: {},
        create: {
          code: `PO-${current.id}-${Date.now()}`,
          procurementRequestId: current.id,
          supplierId: current.supplierId,
          warehouseId: current.warehouseId,
          orderedBy: Number(actorId),
          note: current.note,
          items: { create: current.items.map((item) => ({ productId: item.productId, orderedQuantity: item.quantity, unitPrice: item.estimatedImportPrice })) },
        },
      });
    }
    if (status === "REJECTED") {
      data.rejectedBy = Number(actorId);
      data.rejectedAt = new Date();
      data.rejectionReason = rejectionReason;
    }

    const updated = await tx.procurementRequest.update({
      where: { id: current.id },
      data,
      select: PROCUREMENT_REQUEST_SELECT,
    });

    if (status === "SUPERVISOR_APPROVED" || (status === "OPS_REVIEWING" && current.status === "PENDING_SUPERVISOR_APPROVAL")) {
      await notifyRole(tx, {
        roleName: ROLES.OPERATIONS_MANAGER,
        entityType: "PROCUREMENT_REQUEST",
        entityId: current.id,
        actionUrl: "/admin/operations?section=transferHub",
        title: `Yêu cầu nhập hàng #${current.id} đã được quản lý chi nhánh duyệt`,
        message: `${current.warehouse.branch.name} cần bộ phận Vận hành xem xét yêu cầu bổ sung hàng.`,
      });
    }

    if (status === "WAITING_BOD_APPROVAL") {
      await notifyRole(tx, {
        roleName: ROLES.BOD,
        entityType: "PROCUREMENT_REQUEST",
        entityId: current.id,
        actionUrl: "/admin/bod?section=approvals&approval-view=procurement",
        title: `Yêu cầu nhập hàng #${current.id} cần Ban điều hành phê duyệt`,
        message: `Bộ phận Vận hành đã trình yêu cầu nhập hàng của ${current.warehouse.branch.name} lên Ban điều hành.`,
      });
    }

    if (status === "BOD_APPROVED") {
      await notifyRole(tx, {
        roleName: ROLES.WAREHOUSE_STAFF,
        branchId: current.warehouse.branchId,
        entityType: "PROCUREMENT_REQUEST",
        entityId: current.id,
        actionUrl: "/staff/warehouse-staff?section=transferCreate",
        title: `Yêu cầu nhập hàng #${current.id} đã được phê duyệt`,
        message: "Ban điều hành đã duyệt nhập hàng từ nhà cung cấp. Kho có thể hoàn tất nhận hàng khi hàng đến.",
      });
    }

    if (status === "REJECTED") {
      await notifyUsers(tx, [{ id: current.requestedBy }], {
        title: `Yêu cầu nhập hàng #${current.id} đã bị từ chối`,
        message: rejectionReason,
        entityType: "PROCUREMENT_REQUEST",
        entityId: current.id,
        actionUrl: "/staff/warehouse-staff?section=transferCreate",
      });
    }

    await tx.auditLog.create({ data: { userId: Number(actorId), module: "procurement", action: `procurement.${String(status).toLowerCase()}`, description: `Procurement #${current.id}: ${current.status} -> ${status}`, oldValue: { status: current.status }, newValue: { status, rejectionReason: rejectionReason || null } } });

    return updated;
  }, OPERATIONAL_TRANSACTION_OPTIONS);
}

export {
  createProcurementRequest,
  updateProcurementRequestStatus,
};
