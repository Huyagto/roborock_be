import {
  PRODUCT_BASIC_SELECT,
  SUPPLIER_BASIC_SELECT,
  USER_NAME_SELECT,
  WAREHOUSE_WITH_BRANCH_SELECT,
} from "@/modules/inventory/repository/inventory.selectors.js";

const PROCUREMENT_ITEM_SELECT = {
  id: true,
  quantity: true,
  estimatedImportPrice: true,
  product: { select: PRODUCT_BASIC_SELECT },
};

const PROCUREMENT_REQUEST_SELECT = {
  id: true,
  status: true,
  note: true,
  sourcingSnapshot: true,
  sourcingDecision: true,
  sourcingJustification: true,
  shortageRequestIds: true,
  sourcedAt: true,
  createdAt: true,
  supervisorApprovedAt: true,
  opsReviewedAt: true,
  bodApprovedAt: true,
  completedAt: true,
  rejectionReason: true,
  rejectedAt: true,
  warehouse: { select: WAREHOUSE_WITH_BRANCH_SELECT },
  supplier: { select: SUPPLIER_BASIC_SELECT },
  requester: { select: USER_NAME_SELECT },
  supervisorApprover: { select: USER_NAME_SELECT },
  opsReviewer: { select: USER_NAME_SELECT },
  bodApprover: { select: USER_NAME_SELECT },
  importReceipt: {
    select: { id: true, createdAt: true },
  },
  purchaseOrder: {
    select: { id: true, code: true, status: true },
  },
  transfers: {
    select: {
      id: true,
      status: true,
      rejectionReason: true,
      createdAt: true,
      fromWarehouse: {
        select: WAREHOUSE_WITH_BRANCH_SELECT,
      },
    },
    orderBy: { createdAt: "desc" },
  },
  items: { select: PROCUREMENT_ITEM_SELECT },
};

export {
  PROCUREMENT_ITEM_SELECT,
  PROCUREMENT_REQUEST_SELECT,
};
