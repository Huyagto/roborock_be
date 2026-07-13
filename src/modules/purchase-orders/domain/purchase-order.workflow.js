import { defineWorkflow } from "@/shared/domain/workflow.js";

export default defineWorkflow({
  send: { to: "SENT_TO_SUPPLIER", from: ["DRAFT"], roles: ["OPERATIONS_MANAGER", "BOD"] },
  confirm: { to: "SUPPLIER_CONFIRMED", from: ["SENT_TO_SUPPLIER", "DELAYED"], roles: ["OPERATIONS_MANAGER", "BOD"] },
  reject: { to: "SUPPLIER_REJECTED", from: ["SENT_TO_SUPPLIER"], roles: ["OPERATIONS_MANAGER", "BOD"] },
  delay: { to: "DELAYED", from: ["SENT_TO_SUPPLIER", "SUPPLIER_CONFIRMED"], roles: ["OPERATIONS_MANAGER"] },
  cancel: { to: "CANCELLED", from: ["DRAFT", "SENT_TO_SUPPLIER", "SUPPLIER_CONFIRMED", "DELAYED"], roles: ["OPERATIONS_MANAGER", "BOD"] },
  close: { to: "CLOSED", from: ["FULLY_RECEIVED"], roles: ["OPERATIONS_MANAGER", "BOD"] },
});
