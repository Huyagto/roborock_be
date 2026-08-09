const BRANCH_BASIC_SELECT = {
  id: true,
  name: true,
};

const USER_NAME_SELECT = {
  id: true,
  fullName: true,
};

const PRODUCT_BASIC_SELECT = {
  id: true,
  name: true,
  sku: true,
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
        orderBy: [
          { isPrimary: "desc" },
          { sortOrder: "asc" },
          { id: "asc" },
        ],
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
  purpose: true,
  paidAt: true,
};

const ORDER_STATUS_HISTORY_SELECT = {
  id: true,
  oldStatus: true,
  newStatus: true,
  changedAt: true,
  changer: { select: USER_NAME_SELECT },
};

const CUSTOMER_CONTACT_SELECT = {
  id: true,
  fullName: true,
  email: true,
  profiles: {
    select: {
      id: true,
      phone: true,
      address: true,
      isDefault: true,
    },
    orderBy: { isDefault: "desc" },
    take: 1,
  },
};

const ONLINE_ORDER_WORKBENCH_SELECT = {
  id: true,
  status: true,
  paymentMethod: true,
  totalAmount: true,
  shippingFee: true,
  depositAmount: true,
  codAmountDue: true,
  depositStatus: true,
  codDepositProvider: true,
  deliveryFailureReason: true,
  outboundShippingCost: true,
  returnShippingCost: true,
  depositForfeitedAmount: true,
  depositRefundedAmount: true,
  shippingProvider: true,
  shippingOrderCode: true,
  trackingUrl: true,
  shippingAddress: true,
  trackingNumber: true,
  note: true,
  outboundEvidenceUrl: true,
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

const CUSTOMER_TICKET_WORKBENCH_SELECT = {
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

export {
  CUSTOMER_CONTACT_SELECT,
  CUSTOMER_TICKET_WORKBENCH_SELECT,
  ONLINE_ORDER_WORKBENCH_SELECT,
};
