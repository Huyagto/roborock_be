import {
  PRODUCT_BASIC_SELECT,
} from "@/modules/inventory/repository/inventory.selectors.js";

const TRANSFER_ITEM_SELECT = {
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

export { TRANSFER_ITEM_SELECT };
