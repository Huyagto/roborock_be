const BRANCH_BASIC_SELECT = {
  id: true,
  name: true,
};

export const WAREHOUSE_WITH_BRANCH_SELECT = {
  id: true,
  name: true,
  branch: { select: BRANCH_BASIC_SELECT },
};

export const SUPPLIER_BASIC_SELECT = {
  id: true,
  name: true,
};

export const PRODUCT_BASIC_SELECT = {
  id: true,
  name: true,
  sku: true,
};

export const PRODUCT_WITH_STOCK_PRICING_SELECT = {
  ...PRODUCT_BASIC_SELECT,
  thumbnail: true,
  pricePos: true,
  priceOnline: true,
  sortOrder: true,
  status: true,
  displayStatus: true,
  category: {
    select: {
      id: true,
      name: true,
    },
  },
};

export const TRANSFER_ITEM_SELECT = {
  id: true,
  quantity: true,
  approvedQuantity: true,
  committedQuantity: true,
  dispatchedQuantity: true,
  receivedQuantity: true,
  damagedQuantity: true,
  missingQuantity: true,
  discrepancyNote: true,
  product: { select: PRODUCT_BASIC_SELECT },
};

export const IMPORT_RECEIPT_ITEM_SELECT = {
  id: true,
  quantity: true,
  importPrice: true,
  product: { select: PRODUCT_BASIC_SELECT },
};

const POS_ORDER_ITEM_SELECT = {
  id: true,
  productId: true,
  quantity: true,
  price: true,
  product: {
    select: {
      ...PRODUCT_BASIC_SELECT,
      thumbnail: true,
      images: {
        where: { deletedAt: null },
        select: { imageUrl: true },
        orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }, { id: "asc" }],
        take: 5,
      },
    },
  },
};

const POS_PAYMENT_SELECT = {
  id: true,
  method: true,
  amount: true,
  status: true,
  paidAt: true,
};

export const USER_NAME_SELECT = {
  id: true,
  fullName: true,
};

export const USER_NAME_EMAIL_SELECT = {
  ...USER_NAME_SELECT,
  email: true,
};

export const PROCUREMENT_ITEM_SELECT = {
  id: true,
  quantity: true,
  estimatedImportPrice: true,
  product: { select: PRODUCT_BASIC_SELECT },
};

const ORDER_STATUS_HISTORY_SELECT = {
  id: true,
  oldStatus: true,
  newStatus: true,
  changedAt: true,
  changer: { select: USER_NAME_SELECT },
};

export const CUSTOMER_CONTACT_SELECT = {
  id: true,
  fullName: true,
  email: true,
  profiles: {
    select: { id: true, phone: true, address: true, isDefault: true },
    orderBy: { isDefault: "desc" },
    take: 1,
  },
};

export const ONLINE_ORDER_WORKBENCH_SELECT = {
  id: true,
  status: true,
  paymentMethod: true,
  totalAmount: true,
  shippingFee: true,
  shippingProvider: true,
  shippingOrderCode: true,
  trackingUrl: true,
  shippingAddress: true,
  trackingNumber: true,
  note: true,
  createdAt: true,
  branch: { select: BRANCH_BASIC_SELECT },
  customer: { select: CUSTOMER_CONTACT_SELECT },
  assignedStaff: { select: USER_NAME_SELECT },
  items: { select: POS_ORDER_ITEM_SELECT },
  payments: { select: POS_PAYMENT_SELECT },
  statusHistories: {
    select: ORDER_STATUS_HISTORY_SELECT,
    orderBy: { changedAt: "desc" },
    take: 12,
  },
};

export const CUSTOMER_TICKET_WORKBENCH_SELECT = {
  id: true,
  type: true,
  status: true,
  subject: true,
  message: true,
  resolution: true,
  createdAt: true,
  updatedAt: true,
  resolvedAt: true,
  branch: { select: BRANCH_BASIC_SELECT },
  customer: { select: CUSTOMER_CONTACT_SELECT },
  assignedService: { select: USER_NAME_SELECT },
  assignedTech: { select: USER_NAME_SELECT },
  resolver: { select: USER_NAME_SELECT },
  order: {
    select: {
      id: true,
      code: true,
      status: true,
      paymentMethod: true,
      shippingAddress: true,
      createdAt: true,
      deliveredAt: true,
    },
  },
  posOrder: {
    select: {
      id: true,
      status: true,
      paymentMethod: true,
      createdAt: true,
    },
  },
  product: { select: PRODUCT_BASIC_SELECT },
};

export const POS_ORDER_WORKBENCH_SELECT = {
  id: true,
  customerId: true,
  totalAmount: true,
  paymentMethod: true,
  status: true,
  note: true,
  createdAt: true,
  branch: { select: BRANCH_BASIC_SELECT },
  customer: { select: CUSTOMER_CONTACT_SELECT },
  staff: { select: USER_NAME_SELECT },
  items: { select: POS_ORDER_ITEM_SELECT },
  payments: { select: POS_PAYMENT_SELECT },
};

export const POS_ORDER_PICK_REQUEST_SELECT = {
  id: true,
  customerId: true,
  totalAmount: true,
  paymentMethod: true,
  status: true,
  note: true,
  createdAt: true,
  branch: { select: BRANCH_BASIC_SELECT },
  customer: { select: CUSTOMER_CONTACT_SELECT },
  staff: { select: USER_NAME_SELECT },
  items: { select: POS_ORDER_ITEM_SELECT },
  payments: { select: POS_PAYMENT_SELECT },
};

export const PROCUREMENT_REQUEST_WORKBENCH_SELECT = {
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
  importReceipt: { select: { id: true, createdAt: true } },
  purchaseOrder: { select: { id: true, code: true, status: true } },
  transfers: {
    select: {
      id: true,
      status: true,
      rejectionReason: true,
      createdAt: true,
      fromWarehouse: { select: WAREHOUSE_WITH_BRANCH_SELECT },
    },
    orderBy: { createdAt: "desc" },
  },
  items: { select: PROCUREMENT_ITEM_SELECT },
};
