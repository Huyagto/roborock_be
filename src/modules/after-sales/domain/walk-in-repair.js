function normalizeWalkInEmail(value) {
  const email = String(value || "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

function classifyCustomerLookup(value) {
  const email = normalizeWalkInEmail(value);
  if (email) return { type: "email", value: email };
  throw { status: 400, code: "CUSTOMER_LOOKUP_INVALID", message: "Vui lòng nhập đầy đủ địa chỉ email khách hàng" };
}

export { classifyCustomerLookup, normalizeWalkInEmail };
