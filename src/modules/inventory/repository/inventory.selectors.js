const BRANCH_BASIC_SELECT = {
  id: true,
  name: true,
};

const WAREHOUSE_WITH_BRANCH_SELECT = {
  id: true,
  name: true,
  branch: { select: BRANCH_BASIC_SELECT },
};

const SUPPLIER_BASIC_SELECT = {
  id: true,
  name: true,
};

const PRODUCT_BASIC_SELECT = {
  id: true,
  name: true,
  sku: true,
};

const PRODUCT_WITH_STOCK_PRICING_SELECT = {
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

const IMPORT_RECEIPT_ITEM_SELECT = {
  id: true,
  quantity: true,
  importPrice: true,
  product: { select: PRODUCT_BASIC_SELECT },
};

const USER_NAME_SELECT = {
  id: true,
  fullName: true,
};

const USER_NAME_EMAIL_SELECT = {
  ...USER_NAME_SELECT,
  email: true,
};

export {
  IMPORT_RECEIPT_ITEM_SELECT,
  PRODUCT_BASIC_SELECT,
  PRODUCT_WITH_STOCK_PRICING_SELECT,
  SUPPLIER_BASIC_SELECT,
  USER_NAME_EMAIL_SELECT,
  USER_NAME_SELECT,
  WAREHOUSE_WITH_BRANCH_SELECT,
};
