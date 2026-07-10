export function normalizeCustomerPhone(customer) {
  if (!customer) return customer;
  const primaryProfile = customer.profiles?.[0];
  return {
    ...customer,
    phone: primaryProfile?.phone || null,
    address: primaryProfile?.address || null,
  };
}

export function normalizeOrderCustomer(order) {
  if (!order?.customer) return order;
  return {
    ...order,
    customer: normalizeCustomerPhone(order.customer),
  };
}

export function normalizeTicketCustomer(ticket) {
  if (!ticket?.customer) return ticket;
  return {
    ...ticket,
    customer: normalizeCustomerPhone(ticket.customer),
  };
}
