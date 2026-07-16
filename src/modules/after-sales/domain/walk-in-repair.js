function normalizeWalkInEmail(value) {
  const email = String(value || "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

function normalizeVietnamesePhone(value) {
  let phone = String(value || "").trim().replace(/[\s.()\-]/g, "");
  if (phone.startsWith("+84")) phone = `0${phone.slice(3)}`;
  else if (phone.startsWith("84") && !phone.startsWith("840")) phone = `0${phone.slice(2)}`;
  return /^0\d{9}$/.test(phone) ? phone : null;
}

function classifyCustomerLookup(value) {
  const raw = String(value || "").trim();
  const email = normalizeWalkInEmail(raw);
  if (email) return { type: "email", value: email };
  const phone = normalizeVietnamesePhone(raw);
  if (phone) return { type: "phone", value: phone };
  throw { status: 400, code: "CUSTOMER_LOOKUP_INVALID", message: "Enter a complete email address or Vietnamese phone number" };
}

export { classifyCustomerLookup, normalizeVietnamesePhone, normalizeWalkInEmail };
