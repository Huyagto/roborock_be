import { defineWorkflow } from "@/shared/domain/workflow.js";

export default defineWorkflow({
  send: { to: "SENT_TO_SUPPLIER", from: ["DRAFT"], roles: ["BOD"] },
  confirm: { to: "SUPPLIER_CONFIRMED", from: ["SENT_TO_SUPPLIER", "DELAYED"], roles: ["BOD"] },
  reject: { to: "SUPPLIER_REJECTED", from: ["SENT_TO_SUPPLIER"], roles: ["BOD"] },
  delay: { to: "DELAYED", from: ["SENT_TO_SUPPLIER", "SUPPLIER_CONFIRMED"], roles: ["OPERATIONS_MANAGER"] },
  cancel: { to: "CANCELLED", from: ["DRAFT", "SENT_TO_SUPPLIER", "SUPPLIER_CONFIRMED", "DELAYED"], roles: ["BOD"] },
  close: { to: "CLOSED", from: ["FULLY_RECEIVED"], roles: ["BOD"] },
});
