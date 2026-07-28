function normalizeCustomerPhone(customer) {
  if (!customer) return customer;
  const primaryProfile = customer.profiles?.[0];
  return {
    ...customer,
    phone: primaryProfile?.phone || null,
    address: primaryProfile?.address || null,
  };
}

function normalizeOrderCustomer(order) {
  if (!order?.customer) return order;
  return {
    ...order,
    customer: normalizeCustomerPhone(order.customer),
  };
}

function normalizeTicketCustomer(ticket) {
  if (!ticket) return ticket;
  return {
    ...ticket,
    customer: ticket.customer
      ? normalizeCustomerPhone(ticket.customer)
      : ticket.customer,
    posOrder: ticket.posOrder
      ? { ...ticket.posOrder, code: `POS-${ticket.posOrder.id}` }
      : null,
  };
}

function splitShippingAddress(value) {
  const [name = "", phone = "", email = "", ...rest] =
    String(value || "")
      .split("|")
      .map((part) => part.trim());

  return {
    name,
    phone,
    email,
    address: rest.join(" | "),
  };
}

export {
  normalizeCustomerPhone,
  normalizeOrderCustomer,
  normalizeTicketCustomer,
  splitShippingAddress,
};
