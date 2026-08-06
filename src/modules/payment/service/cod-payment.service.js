async function settleCodPaymentOnDelivery(tx, orderId, paidAt = new Date()) {
  const order = await tx.order.findUnique({
    where: { id: Number(orderId) },
    select: { id: true, paymentMethod: true, totalAmount: true, codAmountDue: true, depositStatus: true },
  });
  if (!order || order.paymentMethod !== "COD") return null;

  const existing = await tx.payment.findFirst({
    where: { orderId: order.id, method: "COD", purpose: "COD_BALANCE" },
    orderBy: { id: "desc" },
  });
  if (existing && ["SUCCEEDED", "PARTIALLY_REFUNDED", "REFUNDED"].includes(existing.status)) return existing;

  if (existing) {
    return tx.payment.update({
      where: { id: existing.id },
      data: {
        amount: Number(order.codAmountDue ?? order.totalAmount),
        status: "SUCCEEDED",
        paidAt,
        transactionCode: existing.transactionCode || `COD-${order.id}`,
      },
    });
  }

  return tx.payment.create({
    data: {
      orderId: order.id,
      method: "COD",
      purpose: "COD_BALANCE",
      amount: Number(order.codAmountDue ?? order.totalAmount),
      status: "SUCCEEDED",
      paidAt,
      transactionCode: `COD-${order.id}`,
    },
  });
}

export { settleCodPaymentOnDelivery };
