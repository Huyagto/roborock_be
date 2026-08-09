const BRANCH_BASIC_SELECT = {
  id: true,
  name: true,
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
  paidAt: true,
};

const USER_NAME_SELECT = {
  id: true,
  fullName: true,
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

const POS_ORDER_WORKBENCH_SELECT = {
  id: true,
  customerId: true,
  totalAmount: true,
  paymentMethod: true,
  status: true,
  note: true,
  outboundEvidenceUrl: true,
  createdAt: true,
  branch: { select: BRANCH_BASIC_SELECT },
  customer: { select: CUSTOMER_CONTACT_SELECT },
  staff: { select: USER_NAME_SELECT },
  items: { select: POS_ORDER_ITEM_SELECT },
  payments: { select: POS_PAYMENT_SELECT },
};

export {
  CUSTOMER_CONTACT_SELECT,
  POS_ORDER_WORKBENCH_SELECT,
};
