import { routeOrderToBranch } from "@/modules/orders/adapter/orders-branch-routing.adapter.js";
import { quoteOrderShipping } from "@/modules/orders/adapter/orders-shipping-quote.adapter.js";
import { notifyStaffAboutCreatedOrder } from "@/modules/orders/adapter/orders-staff-notification.adapter.js";

const ordersCheckoutPorts = Object.freeze({
  notifyStaffAboutCreatedOrder,
  quoteOrderShipping,
  routeOrderToBranch,
});

export { ordersCheckoutPorts };
