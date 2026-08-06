import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const servicePath = path.join(directory, "../src/modules/customer-care/service/online-order.service.js");
const ROLES = {
  CUSTOMER_SERVICE_STAFF: "CUSTOMER_SERVICE_STAFF",
  STORE_SUPERVISOR: "STORE_SUPERVISOR",
  WAREHOUSE_STAFF: "WAREHOUSE_STAFF",
};

async function createService({ roleName, status, depositAmount = 500_000 }) {
  const updates = [];
  const order = {
    id: 91,
    status,
    depositAmount,
    totalAmount: 10_000_000,
    shippingFee: 30_000,
    items: [],
    payments: [],
  };
  const service = await loadModuleWithMocks(servicePath, {
    "@/modules/customer-care/repository/customer-care.repository.js": {
      listOnlineOrders: async () => [order],
      updateOnlineOrderDetails: async () => order,
      updateOnlineOrderStatus: async (_id, input) => {
        updates.push(input);
        return { ...order, ...input.payload, status: input.status };
      },
    },
    "@/shared/audit/audit.service.js": { recordAudit: async () => undefined },
    "@/shared/constants/roles.js": { ROLES },
    "@/shared/services/shipping.service.js": { createShippingOrder: async () => ({}) },
    "@/modules/customer-care/service/customer-care-scope.service.js": {
      getRoleName: (scope) => scope.roleName,
      getScope: async () => ({ roleName, branchIds: [1] }),
    },
    "@/modules/customer-care/domain/customer-care.policy.js": {
      getOnlineOrderBranchIds: (scope) => scope.branchIds,
      toNumber: (value) => Number(value || 0),
      assertRole: (actual, allowed) => {
        if (!allowed.includes(actual)) throw { status: 403, code: "PERMISSION_DENIED" };
      },
      assertStatusTransition: (from, to, transitions) => {
        if (!(transitions[from] || []).includes(to)) throw { status: 400, code: "INVALID_WORKFLOW_TRANSITION" };
      },
    },
  });
  return { service, updates };
}

test("CSKH records COD delivery failure reason and both shipping costs", async () => {
  const { service, updates } = await createService({ roleName: ROLES.CUSTOMER_SERVICE_STAFF, status: "SHIPPING" });
  await service.updateOnlineOrderStatus(7, 91, {
    status: "DELIVERY_FAILED",
    failureReason: "Customer refused delivery",
    outboundShippingCost: 80_000,
    returnShippingCost: 70_000,
  });
  assert.deepEqual(JSON.parse(JSON.stringify(updates[0].payload)), {
    status: "DELIVERY_FAILED",
    failureReason: "Customer refused delivery",
    outboundShippingCost: 80_000,
    returnShippingCost: 70_000,
  });
});

test("Warehouse alone advances a returned COD parcel to deposit review", async () => {
  const first = await createService({ roleName: ROLES.WAREHOUSE_STAFF, status: "RETURNING_TO_WAREHOUSE" });
  await first.service.updateOnlineOrderStatus(8, 91, { status: "RETURNED_TO_WAREHOUSE" });
  assert.equal(first.updates[0].status, "RETURNED_TO_WAREHOUSE");

  const second = await createService({ roleName: ROLES.WAREHOUSE_STAFF, status: "RETURNED_TO_WAREHOUSE" });
  await second.service.updateOnlineOrderStatus(8, 91, { status: "DEPOSIT_REVIEW" });
  assert.equal(second.updates[0].status, "DEPOSIT_REVIEW");
});

test("Supervisor settlement must account for every đồng of the paid deposit", async () => {
  const mismatch = await createService({ roleName: ROLES.STORE_SUPERVISOR, status: "DEPOSIT_REVIEW" });
  await assert.rejects(
    mismatch.service.updateOnlineOrderStatus(9, 91, { status: "CANCELLED", depositForfeitedAmount: 150_000, depositRefundedAmount: 300_000, decisionNote: "Wrong total" }),
    (error) => error.code === "COD_DEPOSIT_DECISION_MISMATCH",
  );

  const exact = await createService({ roleName: ROLES.STORE_SUPERVISOR, status: "DEPOSIT_REVIEW" });
  await exact.service.updateOnlineOrderStatus(9, 91, { status: "CANCELLED", depositForfeitedAmount: 150_000, depositRefundedAmount: 350_000, decisionNote: "Actual delivery costs" });
  assert.equal(exact.updates[0].status, "CANCELLED");
});
