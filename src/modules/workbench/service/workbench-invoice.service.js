import * as repo from "@/modules/workbench/repository/workbench.repository.js";
import { buildInvoiceHtml, buildInvoicePdf, buildInvoiceText } from "@/modules/workbench/domain/pos-invoice.document.js";
import { getScope } from "@/modules/workbench/service/workbench-scope.service.js";

const toNumber = (value) => value == null ? 0 : Number(value);

function normalizeInvoice(invoice) {
  return {
    ...invoice,
    totalAmount: toNumber(invoice.totalAmount),
    pricing: invoice.pricing ? { ...invoice.pricing, subtotal: toNumber(invoice.pricing.subtotal), discountValue: toNumber(invoice.pricing.discountValue), discountAmount: toNumber(invoice.pricing.discountAmount), totalAmount: toNumber(invoice.pricing.totalAmount) } : undefined,
    items: invoice.items.map((item) => ({ ...item, price: toNumber(item.price), lineTotal: toNumber(item.price) * Number(item.quantity || 0) })),
    payments: (invoice.payments || []).map((payment) => ({ ...payment, amount: toNumber(payment.amount) })),
  };
}

async function getPosOrderInvoice(userId, id) {
  const { branchIds } = await getScope(userId);
  const invoice = await repo.getPosOrderInvoice({ branchIds, id });
  if (!invoice) throw { status: 404, message: "POS order not found", code: "RESOURCE_NOT_FOUND" };
  return normalizeInvoice(invoice);
}

async function exportPosOrderInvoice(userId, id, format = "pdf") {
  const invoice = await getPosOrderInvoice(userId, id);
  const builders = { txt: ["text/plain; charset=utf-8", buildInvoiceText], html: ["text/html; charset=utf-8", buildInvoiceHtml], pdf: ["application/pdf", buildInvoicePdf] };
  const [mimeType, build] = builders[format] || builders.pdf;
  return { fileName: `pos-invoice-${invoice.id}.${format}`, mimeType, body: build(invoice) };
}

export { exportPosOrderInvoice, getPosOrderInvoice };
