import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const serviceDirectory = path.join(directory, "../src/modules/workbench/service");

const ROLES = {
  BOD: "BOD",
  CUSTOMER_SERVICE_STAFF: "CUSTOMER_SERVICE_STAFF",
  OPERATIONS_MANAGER: "OPERATIONS_MANAGER",
  POS_STAFF: "POS_STAFF",
  STORE_SUPERVISOR: "STORE_SUPERVISOR",
  SYSTEM_ADMIN: "SYSTEM_ADMIN",
  TECHNICAL_STAFF: "TECHNICAL_STAFF",
  WAREHOUSE_STAFF: "WAREHOUSE_STAFF",
};

function toPlainData(value) {
  return JSON.parse(JSON.stringify(value));
}

function createService({ repo = {}, scope, shippingResult = { trackingNumber: "GHN-100" }, serviceFile } = {}) {
  const audits = [];
  const transitions = [];
  const mocks = {
    "@/modules/workbench/repository/workbench.repository.js": repo,
    "@/modules/inventory-workflows/domain/inventory-workflows.policy.js": {
      assertInventoryTransition: (...args) => transitions.push(args),
    },
    "@/shared/audit/audit.service.js": {
      recordAudit: async (entry) => audits.push(entry),
    },
    "@/shared/constants/roles.js": { ROLES },
    "@/shared/domain/device-code.js": { listDeviceUnits: () => [] },
    "@/modules/tech/domain/tech-workflow.policy.js": {
      assertFaultyProductTransition: () => undefined,
    },
    bcryptjs: { default: { hash: async () => "hashed" } },
    "@/config/env.js": { default: { BCRYPT_SALT_ROUNDS: 10 } },
    "@/shared/services/shipping.service.js": {
      createShippingOrder: async () => shippingResult,
    },
    "@/modules/workbench/service/workbench-scope.service.js": {
      getRoleName: (value) => value.roleName,
      getScope: async () => scope,
    },
    "@/modules/workbench/service/workbench-invoice.service.js": {
      exportPosOrderInvoice: async () => undefined,
      getPosOrderInvoice: async () => undefined,
    },
    "@/modules/workbench/service/workbench-report.service.js": {
      getBranchPerformanceReport: async () => undefined,
      getFaultyProductAnalytics: async () => undefined,
      getSlowMovingInventoryReport: async () => undefined,
      getStaffSalesReport: async () => undefined,
      listFaultyProductDecisionHistory: async () => undefined,
      listProcurementApprovalHistory: async () => undefined,
    },
    "@/modules/workbench/service/workbench-notification.service.js": {
      listNotifications: async () => undefined,
      markAllNotificationsRead: async () => undefined,
      markNotificationRead: async () => undefined,
    },
  };

  return loadModuleWithMocks(path.join(serviceDirectory, serviceFile), mocks).then((service) => ({ service, audits, transitions }));
}

test("overview keeps global scope explicit in its response", async () => {
  const { service } = await createService({
    serviceFile: "workbench-core.service.js",
    scope: { roleName: ROLES.SYSTEM_ADMIN, branchIds: null },
    repo: { getOverview: async ({ branchIds }) => ({ branchIds, totalOrders: 14 }) },
  });

  assert.deepEqual(toPlainData(await service.getOverview(99)), {
    branchIds: [],
    scope: "global",
    totalOrders: 14,
  });
});

test("transfer dispatch enforces source warehouse scope and records the transition", async () => {
  const calls = [];
  const { service, audits, transitions } = await createService({
    serviceFile: "workbench-inventory.service.js",
    scope: { roleName: ROLES.WAREHOUSE_STAFF, branchIds: [9] },
    repo: {
      listTransfers: async () => [{
        id: 41,
        status: "SOURCE_WAREHOUSE_PICKING",
        fromWarehouse: { branch: { id: 9 } },
        toWarehouse: { branch: { id: 12 } },
      }],
      updateTransferRequestStatus: async (id, payload) => {
        calls.push({ id, payload });
        return { id, ...payload };
      },
    },
  });

  const result = await service.updateTransferStatus(7, 41, {
    status: "DISPATCHED",
    items: [{ productId: 3, quantity: 2 }],
    note: "Sealed",
    idempotencyKey: "dispatch-41",
  });

  assert.equal(result.status, "DISPATCHED");
  assert.deepEqual(toPlainData(transitions), [["transfer", "SOURCE_WAREHOUSE_PICKING", "DISPATCHED"]]);
  assert.deepEqual(toPlainData(calls), [{
    id: 41,
    payload: {
      status: "DISPATCHED",
      actorId: 7,
      items: [{ productId: 3, quantity: 2 }],
      note: "Sealed",
      idempotencyKey: "dispatch-41",
    },
  }]);
  assert.equal(audits[0].action, "transfer.status.update");
});

test("POS sale uses the only scoped branch and normalizes monetary fields", async () => {
  const calls = [];
  const { service, audits } = await createService({
    serviceFile: "workbench-pos.service.js",
    scope: { roleName: ROLES.POS_STAFF, branchIds: [5] },
    repo: {
      createPosSale: async (payload) => {
        calls.push(payload);
        return {
          id: 81,
          status: "PAID",
          totalAmount: "1200000",
          items: [{ price: "1200000" }],
          payments: [{ amount: "1200000" }],
        };
      },
    },
  });

  const result = await service.createPosSale(18, {
    branchId: 5,
    customerId: 44,
    paymentMethod: "CASH",
    note: "Counter sale",
    markAsPaid: false,
    items: [{ productId: 3, quantity: 1 }],
  });

  assert.equal(calls[0].branchId, 5);
  assert.equal(calls[0].staffId, 18);
  assert.equal(calls[0].markAsPaid, false);
  assert.deepEqual(toPlainData(result), {
    id: 81,
    status: "PAID",
    totalAmount: 1200000,
    items: [{ price: 1200000 }],
    payments: [{ amount: 1200000 }],
  });
  assert.equal(audits[0].action, "pos.sale.create");
});

test("shipping an online order passes the shipping result to the repository", async () => {
  const calls = [];
  const { service, audits } = await createService({
    serviceFile: "workbench-customer.service.js",
    scope: { roleName: ROLES.CUSTOMER_SERVICE_STAFF, branchIds: [5] },
    shippingResult: { trackingNumber: "GHN-22" },
    repo: {
      listOnlineOrders: async () => [{
        id: 22,
        status: "READY_TO_SHIP",
        items: [],
        payments: [],
      }],
      updateOnlineOrderStatus: async (id, payload) => {
        calls.push({ id, payload });
        return { id, ...payload, totalAmount: "450000", shippingFee: "30000", items: [], payments: [] };
      },
    },
  });

  const result = await service.updateOnlineOrderStatus(18, 22, { status: "SHIPPING" });

  assert.deepEqual(toPlainData(calls), [{
    id: 22,
    payload: { status: "SHIPPING", actorId: 18, shipping: { trackingNumber: "GHN-22" } },
  }]);
  assert.equal(result.totalAmount, 450000);
  assert.equal(result.shippingFee, 30000);
  assert.equal(audits[0].action, "online-order.status.update");
});

test("POS customer tickets use the selected order's customer, branch, and item", async () => {
  const calls = [];
  const { service, audits } = await createService({
    serviceFile: "workbench-customer.service.js",
    scope: { roleName: ROLES.CUSTOMER_SERVICE_STAFF, branchIds: [5] },
    repo: {
      getPosOrderForCustomerTicket: async () => ({
        id: 91,
        customerId: 44,
        branchId: 5,
        status: "PAID",
        items: [{
          id: 14,
          productId: 3,
          quantity: 2,
          product: { name: "S8", sku: "S8-ULTRA" },
        }],
      }),
      createCustomerTicket: async (payload) => {
        calls.push(payload);
        return { id: 55, status: "OPEN", ...payload };
      },
    },
  });

  const result = await service.createCustomerTicket(18, {
    customerId: 44,
    branchId: 5,
    posOrderId: 91,
    orderItemId: 14,
    productId: 3,
    type: "RETURN",
    reason: "Defective on arrival",
  });

  assert.equal(result.id, 55);
  assert.deepEqual(toPlainData(calls), [{
    customerId: 44,
    branchId: 5,
    posOrderId: 91,
    productId: 3,
    type: "ORDER_SUPPORT",
    subject: "Doi tra san pham",
    message: "Don POS: #91\nSan pham: S8\nSKU: S8-ULTRA\nSo luong da mua: 2\n\nLy do:\nDefective on arrival",
  }]);
  assert.equal(audits[0].action, "customer-ticket.create");
});

test("OPS can create an internal procurement transfer only from an eligible source", async () => {
  const calls = [];
  const request = {
    id: 9,
    status: "OPS_REVIEWING",
    warehouse: { id: 50 },
    items: [{ productId: 2, quantity: 3, product: { id: 2, name: "S8" } }],
  };
  const snapshot = {
    availability: [{
      warehouseId: 7,
      productId: 2,
      transferableQuantity: 3,
      warehouse: { id: 7, name: "Source" },
    }],
  };
  const { service, audits } = await createService({
    serviceFile: "workbench-procurement.service.js",
    scope: { roleName: ROLES.OPERATIONS_MANAGER, branchIds: [5] },
    repo: {
      listProcurementRequests: async () => [request],
      buildProcurementSourcingSnapshot: async () => snapshot,
      createProcurementInternalTransfer: async (payload) => {
        calls.push(payload);
        return { transfer: { id: 71 }, procurementRequest: { status: "OPS_REVIEWING" } };
      },
    },
  });

  const result = await service.createProcurementInternalTransfer(8, 9, { sourceWarehouseId: 7 });

  assert.equal(result.transfer.id, 71);
  assert.deepEqual(toPlainData(calls), [{
    procurementRequestId: 9,
    sourceWarehouseId: 7,
    actorId: 8,
    sourcingSnapshot: snapshot,
  }]);
  assert.equal(audits[0].action, "procurement.internal-transfer.create");
});
