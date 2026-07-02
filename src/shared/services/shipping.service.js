const DEFAULT_PROVIDER = "ROBOROCK_SHIPPING";

function estimateShippingFee({ branch, destination }) {
  const distanceKm = branch?.distanceKm == null ? null : Number(branch.distanceKm);
  if (distanceKm != null && Number.isFinite(distanceKm)) {
    return Math.max(20000, Math.min(120000, Math.round((15000 + distanceKm * 3500) / 1000) * 1000));
  }

  const address = String(destination?.address || "").toLocaleLowerCase("vi");
  const sameCity = branch?.city && address.includes(String(branch.city).toLocaleLowerCase("vi"));
  return sameCity ? 30000 : 50000;
}

async function createShippingOrder({ order }) {
  if (order.status !== "READY_TO_SHIP") {
    throw {
      status: 400,
      code: "SHIPPING_ORDER_NOT_READY",
      message: "Chỉ được tạo vận đơn khi đơn hàng đã READY_TO_SHIP",
    };
  }

  const shippingOrderCode = `RRS-${order.id}-${Date.now().toString(36).toUpperCase()}`;
  return {
    shippingProvider: DEFAULT_PROVIDER,
    shippingOrderCode,
    trackingUrl: `/orders/${order.id}`,
  };
}

export { createShippingOrder, estimateShippingFee };
