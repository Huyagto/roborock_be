import { defineWorkflow } from "@/shared/domain/workflow.js";

export default defineWorkflow({
  submit: { to: "WAITING_STORE_APPROVAL", from: ["DRAFT", "NEED_MORE_INFO"], roles: ["WAREHOUSE_STAFF", "STORE_SUPERVISOR"] },
  "store-approve": { to: "STORE_APPROVED", from: ["WAITING_STORE_APPROVAL"], roles: ["STORE_SUPERVISOR"] },
  "store-reject": { to: "REJECTED", from: ["WAITING_STORE_APPROVAL"], roles: ["STORE_SUPERVISOR"] },
  "ops-review": { to: "OPS_REVIEWING", from: ["STORE_APPROVED"], roles: ["OPERATIONS_MANAGER"] },
  sourcing: { to: "SOURCING", from: ["OPS_REVIEWING"], roles: ["OPERATIONS_MANAGER"] },
});
