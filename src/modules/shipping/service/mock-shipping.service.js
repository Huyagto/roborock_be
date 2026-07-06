function createMockShippingOrder(orderId) {
  const shippingOrderCode = `GHN-MOCK-${orderId}-${Date.now()}`;
  return {
    shippingProvider: "MOCK_GHN",
    shippingOrderCode,
    trackingNumber: shippingOrderCode,
    trackingUrl: `/orders/${orderId}`,
  };
}

export { createMockShippingOrder };
