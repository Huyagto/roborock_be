import { defineWorkflow } from "@/shared/domain/workflow.js";

export default defineWorkflow({
  review: { to: "SERVICE_REVIEWING", from: ["SUBMITTED"], roles: ["CUSTOMER_SERVICE_STAFF", "STORE_SUPERVISOR"] },
  "wait-customer": { to: "WAITING_CUSTOMER", from: ["SERVICE_REVIEWING", "INSPECTING"], roles: ["CUSTOMER_SERVICE_STAFF", "TECHNICAL_STAFF"] },
  "approve-receipt": { to: "APPROVED_FOR_RECEIPT", from: ["SERVICE_REVIEWING"], roles: ["CUSTOMER_SERVICE_STAFF", "STORE_SUPERVISOR"] },
  receive: { to: "PRODUCT_RECEIVED", from: ["APPROVED_FOR_RECEIPT"], roles: ["WAREHOUSE_STAFF"] },
  inspect: { to: "INSPECTING", from: ["PRODUCT_RECEIVED"], roles: ["TECHNICAL_STAFF"] },
  "approve-return": { to: "RETURN_APPROVED", from: ["INSPECTING"], roles: ["BOD"] },
  "approve-exchange": { to: "EXCHANGE_APPROVED", from: ["INSPECTING"], roles: ["STORE_SUPERVISOR", "BOD"] },
  "approve-repair": { to: "REPAIR_APPROVED", from: ["INSPECTING"], roles: ["TECHNICAL_STAFF", "STORE_SUPERVISOR"] },
  repair: { to: "REPAIRING", from: ["REPAIR_APPROVED"], roles: ["TECHNICAL_STAFF"] },
  qc: { to: "QUALITY_CHECK", from: ["REPAIRING"], roles: ["TECHNICAL_STAFF"] },
  handover: { to: "READY_FOR_HANDOVER", from: ["QUALITY_CHECK", "EXCHANGE_APPROVED"], roles: ["CUSTOMER_SERVICE_STAFF", "WAREHOUSE_STAFF"] },
  complete: { to: "COMPLETED", from: ["READY_FOR_HANDOVER"], roles: ["CUSTOMER_SERVICE_STAFF", "STORE_SUPERVISOR"] },
  reject: { to: "REJECTED", from: ["SERVICE_REVIEWING", "INSPECTING"], roles: ["STORE_SUPERVISOR"] },
});
