import { ordersCheckoutPorts } from "@/modules/orders/ports/orders-checkout.ports.js";
import * as repository from "@/modules/orders/repository/orders-storefront.repository.js";
import { calculateCodDeposit } from "@/modules/orders/domain/cod-deposit.policy.js";

const VAT_RATE = 0.1;

function toNumber(value) {
  return value == null ? 0 : Number(value);
}

function normalizeCreatedOrder(order) {
  return {
    ...order,
    totalAmount: toNumber(order.totalAmount),
    shippingFee: toNumber(order.shippingFee),
    depositAmount: toNumber(order.depositAmount),
    codAmountDue: toNumber(order.codAmountDue),
    items: order.items.map((item) => ({
      ...item,
      price: toNumber(item.price),
    })),
    payments: order.payments.map((payment) => ({
      ...payment,
      amount: toNumber(payment.amount),
    })),
  };
}

async function prepareOrder(customerId, payload) {
  const products = await repository.findAvailableProducts(
    payload.items.map((item) => Number(item.productId)),
  );
  const productsById = new Map(
    products.map((product) => [product.id, product]),
  );

  if (productsById.size !== payload.items.length) {
    throw {
      status: 400,
      code: "PRODUCT_NOT_AVAILABLE",
      message: "Some products are not available",
    };
  }

  const items = payload.items.map((item) => {
    const product = productsById.get(Number(item.productId));
    return {
      productId: Number(item.productId),
      quantity: Number(item.quantity),
      price: toNumber(product.priceOnline),
    };
  });
  const orderItems = items.map((item) => ({
    ...item,
    warrantyMonthsAtPurchase: Number(productsById.get(item.productId).warrantyMonths ?? 24),
  }));
  const branch = await ordersCheckoutPorts.routeOrderToBranch({
    items,
    shipping: payload.shipping,
  });
  const subtotal = items.reduce(
    (sum, item) => sum + item.quantity * item.price,
    0,
  );
  const shippingFee = await ordersCheckoutPorts.quoteOrderShipping({
    branch,
    items,
    productsById,
    shipping: payload.shipping,
    subtotal,
  });
  const vat = Math.round(subtotal * VAT_RATE);
  const totalAmount = subtotal + vat + shippingFee;
  const codAmounts = payload.paymentMethod === "COD"
    ? calculateCodDeposit(totalAmount)
    : { depositAmount: 0, codAmountDue: 0 };
  const shippingAddress = [
    payload.shipping.name,
    payload.shipping.phone,
    payload.shipping.email,
    payload.shipping.address,
  ]
    .filter(Boolean)
    .join(" | ");

  return {
    branchId: branch.id,
    customerId: Number(customerId),
    items: orderItems,
    note: payload.note || null,
    paymentMethod: payload.paymentMethod,
    codDepositProvider: payload.codDepositProvider,
    ...codAmounts,
    shippingAddress,
    shippingFee,
    totalAmount,
  };
}

async function createOrder(customerId, payload) {
  const preparedOrder = await prepareOrder(customerId, payload);
  const order = await repository.createStorefrontOrder(
    preparedOrder,
    {
      afterCreate: ({ db, order: createdOrder }) =>
        ordersCheckoutPorts.notifyStaffAboutCreatedOrder({
          db,
          order: createdOrder,
        }),
    },
  );

  return normalizeCreatedOrder(order);
}

export { createOrder, prepareOrder };
