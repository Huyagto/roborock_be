import { z } from "zod";
import { WARRANTY_CAUSE_CODES, WARRANTY_FAULT_CODES, WARRANTY_INSPECTION_CHECKS } from "../domain/warranty-workflow.policy.js";
export const listSchema = z.object({ status: z.string().optional(), type: z.string().optional(), flow: z.enum(["externalRepair", "warrantyReplacement"]).optional(), view: z.enum(["queue", "history"]).optional(), limit: z.coerce.number().int().min(1).max(200).default(100) });
export const walkInLookupSchema = z.object({ q: z.string().trim().min(3).max(120) });
export const walkInOrdersSchema = z.object({ customerId: z.coerce.number().int().positive() });
export const productSerialParamsSchema = z.object({ serialNumber: z.string().trim().min(1).max(160) });
const sourceFields = { ticketId: z.coerce.number().int().positive().optional(), orderId: z.coerce.number().int().positive().optional(), posOrderId: z.coerce.number().int().positive().optional(), orderItemId: z.coerce.number().int().positive().optional(), posOrderItemId: z.coerce.number().int().positive().optional(), productId: z.coerce.number().int().positive(), type: z.enum(["RETURN", "EXCHANGE", "WARRANTY"]), componentType: z.enum(["MAIN_DEVICE", "BATTERY", "ACCESSORY"]).default("MAIN_DEVICE"), requestedQuantity: z.coerce.number().int().positive(), deviceCode: z.string().trim().max(120).optional(), serialNumber: z.string().trim().max(120).optional(), issueCategory: z.string().trim().max(100).optional(), deliveryMethod: z.enum(["SELF_DROPOFF", "CARRIER_PICKUP"]).optional(), shippingPayer: z.string().trim().max(50).optional(), originalBoxIntact: z.boolean().optional(), sealIntact: z.boolean().optional(), unauthorizedRepair: z.boolean().optional(), reason: z.string().trim().min(3).max(2000) };
const validateSource = (schema) => schema.refine((value) => Boolean(value.orderId) !== Boolean(value.posOrderId), "Exactly one order source is required").refine((value) => Boolean(value.orderItemId) !== Boolean(value.posOrderItemId), "Exactly one order item source is required");
export const createSchema = validateSource(z.object({ customerId: z.coerce.number().int().positive(), ...sourceFields }));
export const selfCreateSchema = validateSource(z.object(sourceFields));
export const rejectionReasons = ["OUT_OF_WARRANTY", "INVALID_PURCHASE_PROOF", "SEAL_DAMAGED", "UNAUTHORIZED_REPAIR", "NORMAL_WEAR", "CUSTOMER_DAMAGE", "SERIAL_INVALID", "EXTERNAL_CAUSE", "MISUSE_OR_ENVIRONMENT", "NON_VN_MARKET", "UNAUTHORIZED_ACCESSORY", "NO_FAULT_FOUND"];
export const actionSchema = z.object({ note: z.string().trim().max(2000).optional(), acceptedQuantity: z.coerce.number().int().nonnegative().optional(), resolutionType: z.string().trim().max(80).optional(), rejectionReasonCode: z.enum(rejectionReasons).optional() });
export const refundSchema = z.object({ amount: z.coerce.number().positive(), paymentId: z.coerce.number().int().positive().optional() });
export const evidenceSchema = z.object({ type: z.enum(["CUSTOMER_PROOF", "SERIAL_PHOTO", "RECEIPT_PHOTO", "TECH_DIAGNOSIS", "HANDOVER", "REFUND_PROOF"]), url: z.string().trim().url().max(1000) });
export const replacementSchema = z.object({ priceDifference: z.coerce.number().min(0).default(0), note: z.string().trim().max(500).optional() });
export const receiveProductSchema = z.object({ deviceCode: z.string().trim().min(1).max(120), productConfirmed: z.literal(true), receivedCondition: z.string().trim().min(3).max(2000), receivedAccessories: z.array(z.string().trim().max(100)).max(30).default([]), handoverImages: z.array(z.string().url()).max(10).default([]) });
export const inspectionSchema = z.object({ inspectionChecklist: z.array(z.enum(WARRANTY_INSPECTION_CHECKS)).min(1).max(WARRANTY_INSPECTION_CHECKS.length), selectedFaultCodes: z.array(z.enum(WARRANTY_FAULT_CODES)).max(WARRANTY_FAULT_CODES.length).default([]), causeCode: z.enum(WARRANTY_CAUSE_CODES), result: z.enum(["NO_FAULT_FOUND", "WARRANTY_ELIGIBLE", "WARRANTY_REJECTED", "OUT_OF_WARRANTY_SUPPLIER_RETURN", "OUT_OF_WARRANTY_PAID_REPAIR"]), inspectionNote: z.string().trim().min(3).max(3000) });
export const replacementApprovalSchema = z.object({ approved: z.boolean(), note: z.string().trim().min(3).max(2000) });
export const supplierConsentSchema = z.object({ approved: z.boolean() });
export const replacementSerialOptionsQuerySchema = z.object({ warehouseId: z.coerce.number().int().positive() });
export const replacementIssueSchema = z.object({ warehouseId: z.coerce.number().int().positive(), replacementSerialNumber: z.string().trim().min(1).max(160) });
export const supplierDispatchSchema = z.object({ supplierId: z.coerce.number().int().positive(), note: z.string().trim().max(1000).optional() });
export const externalRepairRequestSchema = z.object({ customerRepairConsent: z.literal(true), outOfWarrantyReason: z.string().trim().min(3).max(2000), note: z.string().trim().max(2000).optional() });
export const externalRepairDecisionSchema = z.object({ approved: z.boolean(), reason: z.string().trim().min(3).max(2000) });
const custodySerialNumber = z.string().trim().min(1).max(160);
export const externalRepairCustodySchema = z.object({ serialNumber: custodySerialNumber, note: z.string().trim().max(2000).optional() });
export const externalRepairSendSchema = z.object({ serialNumber: custodySerialNumber, sentExternalAt: z.coerce.date().optional(), note: z.string().trim().max(2000).optional() });
export const externalRepairReturnSchema = z.object({ serialNumber: custodySerialNumber, returnedFromExternalAt: z.coerce.date().optional(), externalRepairResult: z.string().trim().min(3).max(3000), actualRepairCost: z.coerce.number().nonnegative().optional(), note: z.string().trim().max(2000).optional() });
export const externalRepairDeliverySchema = z.object({ serialNumber: custodySerialNumber, note: z.string().trim().max(2000).optional() });
export const walkInCreateSchema = validateSource(z.object({
  customerId: z.coerce.number().int().positive(),
  orderId: z.coerce.number().int().positive().optional(),
  posOrderId: z.coerce.number().int().positive().optional(),
  orderItemId: z.coerce.number().int().positive().optional(),
  posOrderItemId: z.coerce.number().int().positive().optional(),
  productId: z.coerce.number().int().positive(),
  deviceCode: z.string().trim().min(1).max(120).optional(),
  requestedQuantity: z.literal(1).default(1),
  issueCategory: z.string().trim().min(3).max(100),
  reason: z.string().trim().min(3).max(2000),
  receivedCondition: z.string().trim().min(3).max(2000),
  receivedAccessories: z.array(z.string().trim().min(1).max(100)).max(30).default([]),
  intakeNote: z.string().trim().max(2000).optional(),
  confirmedBringToBranch: z.literal(true),
}));
