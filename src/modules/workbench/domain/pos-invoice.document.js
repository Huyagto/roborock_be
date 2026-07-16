function buildInvoiceText(invoice) {
  return [
    "ROBOROCK POS INVOICE",
    `Invoice: POS-${invoice.id}`,
    `Date: ${new Date(invoice.createdAt).toLocaleString("vi-VN")}`,
    `Branch: ${invoice.branch?.name || "-"}`,
    `Cashier: ${invoice.staff?.fullName || "-"}`,
    "",
    "Items:",
    ...invoice.items.map((item) => `- ${item.product?.name || "-"} x${item.quantity} @ ${item.price} = ${item.lineTotal}`),
    "",
    `Subtotal: ${invoice.pricing?.subtotal ?? invoice.totalAmount}`,
    `Discount: ${invoice.pricing?.discountAmount || 0}${invoice.pricing?.discountCode ? ` (${invoice.pricing.discountCode})` : ""}`,
    `Total: ${invoice.totalAmount}`,
    `Status: ${invoice.status}`,
    `Payment: ${(invoice.payments || []).map((payment) => `${payment.method}:${payment.amount}`).join(", ") || invoice.paymentMethod}`,
    invoice.note ? `Note: ${invoice.note}` : "",
  ].filter(Boolean).join("\n");
}

function escapeHtml(value) {
  return String(value ?? "").replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll("\"", "&quot;");
}

function buildInvoiceHtml(invoice) {
  const rows = invoice.items.map((item) => `<tr><td>${escapeHtml(item.product?.name || "-")}</td><td>${escapeHtml(item.product?.sku || "-")}</td><td>${item.quantity}</td><td>${item.price}</td><td>${item.lineTotal}</td></tr>`).join("");
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>POS-${invoice.id}</title><style>body{font-family:Arial,sans-serif;margin:24px;color:#111}table{width:100%;border-collapse:collapse;margin-top:16px}td,th{border:1px solid #ccc;padding:8px;text-align:left}.totals{margin-top:16px}</style></head><body><h1>Roborock POS Invoice</h1><p>Invoice: POS-${invoice.id}</p><p>Date: ${escapeHtml(new Date(invoice.createdAt).toLocaleString("vi-VN"))}</p><p>Branch: ${escapeHtml(invoice.branch?.name || "-")}</p><p>Cashier: ${escapeHtml(invoice.staff?.fullName || "-")}</p><table><thead><tr><th>Product</th><th>SKU</th><th>Qty</th><th>Price</th><th>Total</th></tr></thead><tbody>${rows}</tbody></table><div class="totals"><p>Subtotal: ${invoice.pricing?.subtotal ?? invoice.totalAmount}</p><p>Discount: ${invoice.pricing?.discountAmount || 0}${invoice.pricing?.discountCode ? ` (${escapeHtml(invoice.pricing.discountCode)})` : ""}</p><p>Total: ${invoice.totalAmount}</p><p>Status: ${escapeHtml(invoice.status)}</p>${invoice.note ? `<p>Note: ${escapeHtml(invoice.note)}</p>` : ""}</div></body></html>`;
}

function escapePdfText(value) {
  return String(value ?? "").replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)");
}

function buildInvoicePdf(invoice) {
  const lines = buildInvoiceText(invoice).split("\n");
  const content = ["BT", "/F1 12 Tf", "50 800 Td", ...lines.flatMap((line, index) => index ? ["0 -16 Td", `(${escapePdfText(line)}) Tj`] : [`(${escapePdfText(line)}) Tj`]), "ET"].join("\n");
  const objects = ["1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj", "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj", "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >> endobj", `4 0 obj << /Length ${Buffer.byteLength(content, "utf8")} >> stream\n${content}\nendstream endobj`, "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj"];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const object of objects) { offsets.push(Buffer.byteLength(pdf, "utf8")); pdf += `${object}\n`; }
  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let index = 1; index < offsets.length; index += 1) pdf += `${String(offsets[index]).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(pdf, "utf8");
}

export { buildInvoiceHtml, buildInvoicePdf, buildInvoiceText };
