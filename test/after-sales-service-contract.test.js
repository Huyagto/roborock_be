import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const servicePath = path.join(
  directory,
  "../src/modules/after-sales/service/after-sales.service.js",
);

const toPlain = (value) => JSON.parse(JSON.stringify(value));

const ROLES = {
  SYSTEM_ADMIN: "SYSTEM_ADMIN",
  OPERATIONS_MANAGER: "OPERATIONS_MANAGER",
  BOD: "BOD",
  CUSTOMER: "CUSTOMER",
  CUSTOMER_SERVICE_STAFF: "CUSTOMER_SERVICE_STAFF",
  WAREHOUSE_STAFF: "WAREHOUSE_STAFF",
  TECHNICAL_STAFF: "TECHNICAL_STAFF",
  STORE_SUPERVISOR: "STORE_SUPERVISOR",
};

function createActor(roleName, branchId = 4) {
  return {
    status: "ACTIVE",
    role: { name: roleName },
    branchStaffs: branchId ? [{ branchId }] : [],
    managedBranches: [],
  };
}

function createCase(overrides = {}) {
  return {
    id: 51,
    code: "AS-51",
    type: "WARRANTY",
    status: "WAITING_FOR_PRODUCT",
    version: 1,
    customerId: 7,
    productId: 3,
    branchId: 4,
    assignedTechId: null,
    assignedServiceId: null,
    approvedBy: null,
    history: [],
    refunds: [],
    evidence: [],
    warrantyStatus: "ACTIVE",
    inspectionResult: null,
    inspectedAt: null,
    externalRepair: null,
    ...overrides,
  };
}

async function loadAfterSalesService({
  prismaOverrides = {},
  canInspect = true,
  externalStatuses = {},
} = {}) {
  let transactionCalls = 0;
  const prisma = {
    user: {
      findUnique: async () => createActor(ROLES.CUSTOMER, null),
      findMany: async () => [],
      findFirst: async () => null,
    },
    product: { findMany: async () => [] },
    order: {
      findMany: async () => [],
      findFirst: async () => null,
      findUnique: async () => null,
    },
    posOrder: {
      findMany: async () => [],
      findFirst: async () => null,
      findUnique: async () => null,
    },
    branch: { findMany: async () => [] },
    afterSalesCase: {
      findMany: async () => [],
      findFirst: async () => null,
      aggregate: async () => ({ _sum: { requestedQuantity: 0 } }),
    },
    $transaction: async (callback) => {
      transactionCalls += 1;
      return callback(prisma);
    },
    ...prismaOverrides,
  };

  const service = await loadModuleWithMocks(servicePath, {
    "@/config/prisma.js": { default: prisma },
    "@/config/cloudinary.js": { uploadImage: async () => "https://example.test/image.jpg" },
    "@/shared/constants/roles.js": { ROLES },
    "@/shared/domain/device-code.js": {
      isDeviceCodeForItem: () => true,
      listDeviceUnits: () => [],
    },
    "@/shared/notifications/operational-notification.repository.js": {
      notifyRole: async () => null,
      notifyUsers: async () => null,
    },
    "@/modules/inventory/repository/inventory-reservation.repository.js": {
      reservePosInventory: async () => null,
    },
    "@/shared/services/external-repair-provider.service.js": {
      MOCK_PROVIDER: { code: "ROBOCARE_MOCK", name: "RoboCare Mock" },
      requestExternalRepairQuote: async () => ({ providerCode: "ROBOCARE_MOCK", providerName: "RoboCare Mock", estimatedCost: 350000, status: "QUOTED" }),
      createExternalRepairJob: async () => ({ providerCode: "ROBOCARE_MOCK", providerName: "RoboCare Mock", jobId: "REPAIR-1", status: "ACCEPTED" }),
      completeExternalRepairJob: async () => ({ providerCode: "ROBOCARE_MOCK", jobId: "REPAIR-1", status: "COMPLETED" }),
    },
    "./product-serial-history.service.js": {
      recordProductSerialHistory: async () => null,
      resolveProductSerial: async () => null,
    },
    "../domain/after-sales.workflow.js": { default: {} },
    "../domain/warranty-coverage.js": {
      buildWarrantyCoverage: () => ({
        mainDevice: { expiresAt: "2030-01-01T00:00:00.000Z" },
      }),
    },
    "../domain/warranty-workflow.policy.js": {
      canStartInspection: () => canInspect,
      resolveInspectionStatus: () => "READY_TO_RETURN",
    },
    "../domain/warranty-replacement.policy.js": {
      assertSupervisorReplacementDecision: () => ({ retry: false }),
      assertWarehouseReplacementIssue: () => ({ retry: false }),
    },
    "../domain/external-repair.policy.js": {
      EXTERNAL_REPAIR_VISIBLE_STATUSES: externalStatuses,
      assertExternalRepairSerial: ({ expectedSerialNumber }) => expectedSerialNumber,
      getExternalRepairDecisionConfig: () => ({
        role: ROLES.STORE_SUPERVISOR,
        prefix: "supervisor",
      }),
      resolveExternalRepairCustodyAction: () => ({ retry: false, to: "WAITING_WAREHOUSE_EXTERNAL_SEND" }),
      resolveExternalRepairDecision: () => "WAITING_OPERATIONS_REPAIR_APPROVAL",
      resolveWarehouseExternalRepairAction: () => ({
        retry: false,
        nextStatus: "WAITING_EXTERNAL_REPAIR",
      }),
    },
    "../domain/walk-in-repair.js": {
      classifyCustomerLookup: (value) => ({ type: "email", value }),
    },
  });

  return {
    service,
    transactionCalls: () => transactionCalls,
  };
}

test("customer cannot create an after-sales case for another account", async () => {
  let orderLookups = 0;
  const { service } = await loadAfterSalesService({
    prismaOverrides: {
      user: {
        findUnique: async () => createActor(ROLES.CUSTOMER, null),
        findMany: async () => [],
        findFirst: async () => null,
      },
      order: {
        findMany: async () => [],
        findFirst: async () => {
          orderLookups += 1;
          return null;
        },
        findUnique: async () => null,
      },
    },
  });

  await assert.rejects(
    () => service.create(7, { customerId: 8, orderId: 1 }),
    (error) => error?.code === "PERMISSION_DENIED",
  );
  assert.equal(orderLookups, 0);
});

test("warehouse listing keeps the actor branch scope and restricted warranty visibility", async () => {
  let listQuery;
  const { service } = await loadAfterSalesService({
    externalStatuses: {
      [ROLES.WAREHOUSE_STAFF]: ["WAITING_WAREHOUSE_EXTERNAL_SEND"],
    },
    prismaOverrides: {
      user: {
        findUnique: async () => createActor(ROLES.WAREHOUSE_STAFF, 4),
        findMany: async () => [],
        findFirst: async () => null,
      },
      afterSalesCase: {
        findMany: async (query) => {
          listQuery = toPlain(query);
          return [];
        },
        findFirst: async () => null,
        aggregate: async () => ({ _sum: { requestedQuantity: 0 } }),
      },
    },
  });

  const result = await service.list(12, {
    flow: "externalRepair",
    status: "WAITING_WAREHOUSE_EXTERNAL_SEND",
    type: "WARRANTY",
  });

  assert.deepEqual(result, []);
  assert.deepEqual(listQuery.where.AND[1], { branchId: { in: [4] } });
  assert.deepEqual(listQuery.where.AND.at(-2), { status: "WAITING_WAREHOUSE_EXTERNAL_SEND" });
  assert.deepEqual(listQuery.where.AND.at(-1), { type: "WARRANTY" });
  assert.ok(listQuery.where.AND[0].OR);
});

test("technical inspection cannot start before receipt and device verification", async () => {
  const current = createCase({
    status: "WAITING_FOR_PRODUCT",
    serialVerification: "PENDING",
  });
  const { service, transactionCalls } = await loadAfterSalesService({
    canInspect: false,
    prismaOverrides: {
      user: {
        findUnique: async () => createActor(ROLES.TECHNICAL_STAFF, 4),
        findMany: async () => [],
        findFirst: async () => null,
      },
      afterSalesCase: {
        findMany: async () => [],
        findFirst: async () => current,
        aggregate: async () => ({ _sum: { requestedQuantity: 0 } }),
      },
    },
  });

  await assert.rejects(
    () => service.startWarrantyInspection(12, current.id),
    (error) => error?.code === "DEVICE_NOT_VERIFIED",
  );
  assert.equal(transactionCalls(), 0);
});

test("technical cannot request external repair before an eligible inspection", async () => {
  const current = createCase({
    status: "PRODUCT_RECEIVED",
    warrantyStatus: "ACTIVE",
    inspectionResult: null,
    inspectedAt: null,
  });
  const { service, transactionCalls } = await loadAfterSalesService({
    prismaOverrides: {
      user: {
        findUnique: async () => createActor(ROLES.TECHNICAL_STAFF, 4),
        findMany: async () => [],
        findFirst: async () => null,
      },
      afterSalesCase: {
        findMany: async () => [],
        findFirst: async () => current,
        aggregate: async () => ({ _sum: { requestedQuantity: 0 } }),
      },
    },
  });

  await assert.rejects(
    () => service.requestExternalRepair(12, current.id, { outOfWarrantyReason: "Expired" }),
    (error) => error?.code === "EXTERNAL_REPAIR_NOT_ELIGIBLE",
  );
  assert.equal(transactionCalls(), 0);
});
