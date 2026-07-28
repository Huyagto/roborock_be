import { catalogStorefrontOperations } from "@/modules/catalog/contract/catalog-storefront.contract.js";
import { cartStorefrontOperations } from "@/modules/cart/contract/cart-storefront.contract.js";
import { contentStorefrontOperations } from "@/modules/content/contract/content-storefront.contract.js";
import { customerCareOperations } from "@/modules/customer-care/contract/customer-care-operations.contract.js";
import { locationsStorefrontOperations } from "@/modules/locations/contract/locations-storefront.contract.js";
import { inventoryOperations } from "@/modules/inventory/contract/inventory-operations.contract.js";
import { notificationsStorefrontOperations } from "@/modules/notifications/contract/notifications-storefront.contract.js";
import { ordersStorefrontOperations } from "@/modules/orders/contract/orders-storefront.contract.js";
import { paymentOperations } from "@/modules/payment/contract/payment.contract.js";
import { posOperations } from "@/modules/pos/contract/pos-operations.contract.js";
import { procurementOperations } from "@/modules/procurement/contract/procurement-operations.contract.js";
import { reportingOperations } from "@/modules/reporting/contract/reporting-operations.contract.js";
import { supportStorefrontOperations } from "@/modules/support/contract/support-storefront.contract.js";
import { transfersOperations } from "@/modules/transfers/contract/transfers-operations.contract.js";
import { workbenchCoreOperations } from "@/modules/workbench-core/contract/workbench-core.contract.js";

const apiOperationGroups = Object.freeze([
  catalogStorefrontOperations,
  cartStorefrontOperations,
  contentStorefrontOperations,
  customerCareOperations,
  locationsStorefrontOperations,
  inventoryOperations,
  notificationsStorefrontOperations,
  ordersStorefrontOperations,
  paymentOperations,
  posOperations,
  procurementOperations,
  reportingOperations,
  supportStorefrontOperations,
  transfersOperations,
  workbenchCoreOperations,
]);

export { apiOperationGroups };
