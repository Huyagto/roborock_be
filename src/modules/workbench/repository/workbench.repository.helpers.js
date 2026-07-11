export function decimalToNumber(value) {
  return value == null ? 0 : Number(value);
}

const POS_NOTE_META_PREFIX = "[RBK_META]";

export function encodePosOrderNote(note, meta = {}) {
  const normalizedMeta = Object.fromEntries(
    Object.entries(meta).filter(([, value]) => value !== undefined && value !== null && value !== ""),
  );
  const noteBody = String(note || "").trim();
  if (!Object.keys(normalizedMeta).length) return noteBody || null;
  return `${POS_NOTE_META_PREFIX}${JSON.stringify(normalizedMeta)}\n${noteBody}`.trim();
}

export function decodePosOrderNote(rawNote) {
  const content = String(rawNote || "");
  if (!content.startsWith(POS_NOTE_META_PREFIX)) {
    return {
      note: rawNote || null,
      meta: {},
    };
  }

  const newlineIndex = content.indexOf("\n");
  const metaJson = newlineIndex === -1
    ? content.slice(POS_NOTE_META_PREFIX.length)
    : content.slice(POS_NOTE_META_PREFIX.length, newlineIndex);

  let meta = {};
  try {
    meta = JSON.parse(metaJson || "{}");
  } catch {
    meta = {};
  }

  const note = newlineIndex === -1 ? "" : content.slice(newlineIndex + 1).trim();
  return { note: note || null, meta };
}

function getPosOrderActivityAt(order) {
  const dates = [
    order.createdAt,
    ...(order.payments || []).map((payment) => payment.paidAt),
  ]
    .filter(Boolean)
    .map((value) => new Date(value))
    .filter((date) => !Number.isNaN(date.getTime()));

  if (!dates.length) return order.createdAt || null;
  return dates.sort((a, b) => b.getTime() - a.getTime())[0];
}

export function normalizePosOrder(order) {
  if (!order) return order;
  const { note, meta } = decodePosOrderNote(order.note);
  const createdAt = order.createdAt ?? null;
  const activityAt = getPosOrderActivityAt(order);

  return {
    ...order,
    note,
    createdAt,
    updatedAt: activityAt ?? createdAt,
    pricing: {
      subtotal: decimalToNumber(meta.subtotal ?? order.totalAmount),
      discountCode: meta.discountCode || null,
      discountType: meta.discountType || null,
      discountValue: decimalToNumber(meta.discountValue || 0),
      discountAmount: decimalToNumber(meta.discountAmount || 0),
      totalAmount: decimalToNumber(order.totalAmount),
    },
  };
}

export function splitShippingAddress(value) {
  const [name = "", phone = "", email = "", ...rest] = String(value || "")
    .split("|")
    .map((part) => part.trim());

  return {
    name,
    phone,
    email,
    address: rest.join(" | "),
  };
}
