import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { reportingOperations } from "../src/modules/reporting/contract/reporting-operations.contract.js";
import reportingRouter from "../src/modules/reporting/routes/reporting-operations.route.js";
import {
  reportingBranchReportSendBodySchema,
  reportingSlowMovingInventoryQuerySchema,
  reportingStaffSalesDataSchema,
} from "../src/modules/reporting/validation/reporting-operations.validation.js";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const reportingModuleDirectory = path.join(
  directory,
  "../src/modules/reporting",
);
const reportingControllerPath = path.join(
  reportingModuleDirectory,
  "controller/reporting-operations.controller.js",
);
const reportingRepositoryPath = path.join(
  reportingModuleDirectory,
  "repository/reporting-operations.repository.js",
);
const reportingRoutePath = path.join(
  reportingModuleDirectory,
  "routes/reporting-operations.route.js",
);
const reportingServicePath = path.join(
  reportingModuleDirectory,
  "service/reporting-operations.service.js",
);

const OPERATIONS = Object.freeze([
  reportingOperations.staffSales,
  reportingOperations.branchPerformance,
  reportingOperations.slowMovingInventory,
  reportingOperations.faultyProducts,
  reportingOperations.faultyProductDecisionHistory,
  reportingOperations.bodSummary,
  reportingOperations.branchReportsSend,
]);

function toPlain(value) {
  return JSON.parse(JSON.stringify(value));
}

test("reporting contract preserves seven operations routes and response status", () => {
  assert.deepEqual(
    OPERATIONS.map(
      ({ operationId, owner, audience, method, path: routePath, response }) => ({
        operationId,
        owner,
        audience,
        method,
        path: routePath,
        status: response.status,
      }),
    ),
    [
      {
        operationId: "reporting.operations.staffSales.get",
        owner: "reporting",
        audience: "operations",
        method: "get",
        path: "/workbench/reports/staff-sales",
        status: 200,
      },
      {
        operationId: "reporting.operations.branchPerformance.get",
        owner: "reporting",
        audience: "operations",
        method: "get",
        path: "/workbench/reports/branch-performance",
        status: 200,
      },
      {
        operationId: "reporting.operations.slowMovingInventory.get",
        owner: "reporting",
        audience: "operations",
        method: "get",
        path: "/workbench/reports/slow-moving-inventory",
        status: 200,
      },
      {
        operationId: "reporting.operations.faultyProducts.get",
        owner: "reporting",
        audience: "operations",
        method: "get",
        path: "/workbench/reports/faulty-products",
        status: 200,
      },
      {
        operationId:
          "reporting.operations.faultyProductDecisionHistory.list",
        owner: "reporting",
        audience: "operations",
        method: "get",
        path: "/workbench/approval-history/faulty-products",
        status: 200,
      },
      {
        operationId: "reporting.operations.bodSummary.get",
        owner: "reporting",
        audience: "operations",
        method: "get",
        path: "/workbench/bod-summary",
        status: 200,
      },
      {
        operationId: "reporting.operations.branchReports.send",
        owner: "reporting",
        audience: "operations",
        method: "post",
        path: "/workbench/branch-reports/send",
        status: 200,
      },
    ],
  );
  for (const operation of OPERATIONS) {
    assert.equal(operation.response.envelope, "success");
    for (const schema of Object.values(operation.request || {})) {
      assert.ok(schema.meta()?.id);
      z.toJSONSchema(schema);
    }
    assert.ok(operation.response.data.meta()?.id);
    z.toJSONSchema(operation.response.data);
  }
});

test("reporting route keeps auth, permissions, validation and controller order", async () => {
  const registrations = [];
  const fakeRouter = {
    use(...handlers) {
      registrations.push({ method: "use", path: "/", handlers });
    },
  };
  for (const method of ["get", "post", "patch", "delete", "put"]) {
    fakeRouter[method] = (routePath, ...handlers) => {
      registrations.push({ method, path: routePath, handlers });
    };
  }
  const controllerNames = [
    "getStaffSalesReport",
    "getBranchPerformanceReport",
    "getSlowMovingInventoryReport",
    "getFaultyProductAnalytics",
    "listFaultyProductDecisionHistory",
    "getBodSummary",
    "sendBranchReport",
  ];
  const controllers = Object.fromEntries(
    controllerNames.map((name) => [name, `controller:${name}`]),
  );

  const loaded = await loadModuleWithMocks(reportingRoutePath, {
    express: {
      default: {
        Router: () => fakeRouter,
      },
    },
    "@/middleware/index.js": {
      authMiddleware: "auth:required",
      requireAnyPermission: (...permissions) =>
        `permission:any:${permissions.join("|")}`,
      validate: (schema, source = "body") =>
        `validate:${schema.meta()?.id}:${source}`,
    },
    "@/modules/reporting/controller/reporting-operations.controller.js":
      controllers,
    "@/modules/reporting/contract/reporting-operations.contract.js": {
      reportingOperations,
    },
    "@/shared/contracts/register-operation-route.js": {
      registerOperationRoute: (router, operation, ...handlers) =>
        router[operation.method](operation.path, ...handlers),
    },
  });

  assert.equal(loaded.default, fakeRouter);
  assert.deepEqual(registrations, [
    {
      method: "use",
      path: "/",
      handlers: ["auth:required"],
    },
    {
      method: "get",
      path: "/workbench/reports/staff-sales",
      handlers: [
        "permission:any:analytics.read|user.read|workflow.approve",
        "validate:ReportingStaffSalesQuery:query",
        "controller:getStaffSalesReport",
      ],
    },
    {
      method: "get",
      path: "/workbench/reports/branch-performance",
      handlers: [
        "permission:any:analytics.read|workflow.approve",
        "validate:ReportingBranchPerformanceQuery:query",
        "controller:getBranchPerformanceReport",
      ],
    },
    {
      method: "get",
      path: "/workbench/reports/slow-moving-inventory",
      handlers: [
        "permission:any:inventory.read|analytics.read|workflow.approve",
        "validate:ReportingSlowMovingInventoryQuery:query",
        "controller:getSlowMovingInventoryReport",
      ],
    },
    {
      method: "get",
      path: "/workbench/reports/faulty-products",
      handlers: [
        "permission:any:repair.read|analytics.read|workflow.approve",
        "controller:getFaultyProductAnalytics",
      ],
    },
    {
      method: "get",
      path: "/workbench/approval-history/faulty-products",
      handlers: [
        "permission:any:repair.read|workflow.approve|analytics.read",
        "validate:ReportingApprovalHistoryQuery:query",
        "controller:listFaultyProductDecisionHistory",
      ],
    },
    {
      method: "get",
      path: "/workbench/bod-summary",
      handlers: [
        "permission:any:partner.read|marketing.campaign.read|marketing.lead.read|contract.read|analytics.read",
        "controller:getBodSummary",
      ],
    },
    {
      method: "post",
      path: "/workbench/branch-reports/send",
      handlers: [
        "permission:any:workflow.approve|analytics.read",
        "validate:ReportingBranchReportSendBody:body",
        "controller:sendBranchReport",
      ],
    },
  ]);

  assert.equal(reportingRouter.stack.length, 8);
  assert.equal(reportingRouter.stack[0].handle.name, "authMiddleware");
});

test("reporting controller preserves messages, status and service arguments", async () => {
  const serviceCalls = [];
  const responseCalls = [];
  const service = Object.fromEntries(
    [
      "getStaffSalesReport",
      "getBranchPerformanceReport",
      "getSlowMovingInventoryReport",
      "getFaultyProductAnalytics",
      "listFaultyProductDecisionHistory",
      "getBodSummary",
      "sendBranchReport",
    ].map((name) => [
      name,
      async (...args) => {
        serviceCalls.push([name, ...args]);
        return { operation: name };
      },
    ]),
  );
  const controller = await loadModuleWithMocks(reportingControllerPath, {
    "@/modules/reporting/service/reporting-operations.service.js": service,
    "@/shared/responses/normalize-operational-response.js": {
      normalizeWorkbenchResponseData: (data) => ({ normalized: data }),
    },
    "@/shared/responses/success.js": {
      default: (_res, status, message, data) => {
        responseCalls.push({ status, message, data });
        return data;
      },
    },
  });
  const queryRequest = { user: { id: 9 }, validated: { limit: 20 } };
  const plainRequest = { user: { id: 9 } };
  const bodyRequest = { user: { id: 9 }, validated: { note: "Ready" } };
  const nextCalls = [];
  const next = (error) => nextCalls.push(error);

  await controller.getStaffSalesReport(queryRequest, {}, next);
  await controller.getBranchPerformanceReport(queryRequest, {}, next);
  await controller.getSlowMovingInventoryReport(queryRequest, {}, next);
  await controller.getFaultyProductAnalytics(plainRequest, {}, next);
  await controller.listFaultyProductDecisionHistory(queryRequest, {}, next);
  await controller.getBodSummary(plainRequest, {}, next);
  await controller.sendBranchReport(bodyRequest, {}, next);

  assert.deepEqual(toPlain(serviceCalls), [
    ["getStaffSalesReport", 9, { limit: 20 }],
    ["getBranchPerformanceReport", 9, { limit: 20 }],
    ["getSlowMovingInventoryReport", 9, { limit: 20 }],
    ["getFaultyProductAnalytics", 9],
    ["listFaultyProductDecisionHistory", 9, { limit: 20 }],
    ["getBodSummary", 9],
    ["sendBranchReport", 9, { note: "Ready" }],
  ]);
  assert.deepEqual(
    responseCalls.map(({ status, message }) => ({ status, message })),
    [
      { status: 200, message: "Staff sales report retrieved successfully" },
      {
        status: 200,
        message: "Branch performance report retrieved successfully",
      },
      {
        status: 200,
        message: "Slow moving inventory report retrieved successfully",
      },
      {
        status: 200,
        message: "Faulty product analytics retrieved successfully",
      },
      {
        status: 200,
        message: "Faulty product decision history retrieved successfully",
      },
      { status: 200, message: "BOD summary retrieved successfully" },
      { status: 200, message: "Branch report sent successfully" },
    ],
  );
  assert.ok(
    responseCalls.every(({ data }) => Object.hasOwn(data, "normalized")),
  );
  assert.deepEqual(nextCalls, []);
});

test("reporting service scopes reads and preserves branch report behavior", async () => {
  const repositoryCalls = [];
  const audits = [];
  const repository = {
    findUserScope: async (userId) => {
      repositoryCalls.push(["findUserScope", userId]);
      return {
        id: userId,
        role: { name: "STORE_SUPERVISOR" },
        branchStaffs: [{ branchId: 4 }],
      };
    },
    deriveBranchIds: () => [4],
    getStaffSalesReport: async (query) => {
      repositoryCalls.push(["getStaffSalesReport", query]);
      return [];
    },
    getBranchPerformanceReport: async (query) => {
      repositoryCalls.push(["getBranchPerformanceReport", query]);
      return [];
    },
    getSlowMovingInventoryReport: async (query) => {
      repositoryCalls.push(["getSlowMovingInventoryReport", query]);
      return [];
    },
    getFaultyProductAnalytics: async (query) => {
      repositoryCalls.push(["getFaultyProductAnalytics", query]);
      return { totalCases: 0 };
    },
    listFaultyProductDecisionHistory: async (query) => {
      repositoryCalls.push(["listFaultyProductDecisionHistory", query]);
      return [];
    },
    getBodSummary: async (query) => {
      repositoryCalls.push(["getBodSummary", query]);
      return { revenue: 0 };
    },
    listBranchesByScope: async (query) => {
      repositoryCalls.push(["listBranchesByScope", query]);
      return [{ id: 4, name: "District 1" }];
    },
    getOverview: async (query) => {
      repositoryCalls.push(["getOverview", query]);
      return {
        posRevenue: "10000",
        onlineRevenue: "20000",
        pendingTransfers: 2,
        stocktakingDrafts: 1,
      };
    },
    listPosOrders: async (query) => {
      repositoryCalls.push(["listPosOrders", query]);
      return [{ id: 1 }, { id: 2 }];
    },
    listOnlineOrders: async (query) => {
      repositoryCalls.push(["listOnlineOrders", query]);
      return [
        { id: 3, status: "SHIPPING" },
        { id: 4, status: "SHIPPING" },
        { id: 5, status: null },
      ];
    },
    listFaultyProducts: async (query) => {
      repositoryCalls.push(["listFaultyProducts", query]);
      return [{ id: 6 }];
    },
    listStocktakings: async (query) => {
      repositoryCalls.push(["listStocktakings", query]);
      return [{ status: "SUBMITTED" }, { status: "DRAFT" }];
    },
    sendBranchReport: async (payload) => {
      repositoryCalls.push(["sendBranchReport", payload]);
      return { branch: { id: payload.branchId }, summary: payload.summary };
    },
  };
  const service = await loadModuleWithMocks(reportingServicePath, {
    "@/modules/reporting/repository/reporting-operations.repository.js":
      repository,
    "@/shared/audit/audit.service.js": {
      recordAudit: async (entry) => audits.push(entry),
    },
    "@/shared/constants/roles.js": {
      ROLES: {
        STORE_SUPERVISOR: "STORE_SUPERVISOR",
      },
    },
  });

  await service.getStaffSalesReport(9, { branchId: 4, limit: 10 });
  await service.getBranchPerformanceReport(9, { limit: 11 });
  await service.getSlowMovingInventoryReport(9, {
    daysWithoutMovement: 45,
    limit: 12,
  });
  await service.getFaultyProductAnalytics(9);
  await service.listFaultyProductDecisionHistory(9, { limit: 13 });
  await service.getBodSummary(9);
  const report = await service.sendBranchReport(9, { note: "All good" });

  assert.deepEqual(
    toPlain(
      repositoryCalls.filter(([name]) =>
        [
          "getStaffSalesReport",
          "getBranchPerformanceReport",
          "getSlowMovingInventoryReport",
          "getFaultyProductAnalytics",
          "listFaultyProductDecisionHistory",
          "getBodSummary",
        ].includes(name)),
    ),
    [
      ["getStaffSalesReport", { branchIds: [4], branchId: 4, limit: 10 }],
      ["getBranchPerformanceReport", { branchIds: [4], limit: 11 }],
      [
        "getSlowMovingInventoryReport",
        { branchIds: [4], daysWithoutMovement: 45, limit: 12 },
      ],
      ["getFaultyProductAnalytics", { branchIds: [4] }],
      ["listFaultyProductDecisionHistory", { branchIds: [4], limit: 13 }],
      ["getBodSummary", { branchIds: [4] }],
    ],
  );
  const sent = repositoryCalls.find(([name]) => name === "sendBranchReport");
  assert.deepEqual(toPlain(sent[1]), {
    branchId: 4,
    actorId: 9,
    note: "All good",
    summary: {
      branchName: "District 1",
      posRevenue: 10000,
      onlineRevenue: 20000,
      posOrders: 2,
      onlineOrders: 3,
      faultyProducts: 1,
      pendingTransfers: 2,
      stocktakingDrafts: 1,
      submittedStocktakings: 1,
      orderStatusCounts: {
        SHIPPING: 2,
        UNKNOWN: 1,
      },
    },
  });
  assert.equal(report.summary.orderStatusCounts.SHIPPING, 2);
  assert.deepEqual(toPlain(audits), [{
    userId: 9,
    module: "workbench",
    action: "branch-report.send",
    description: "Sent branch report for District 1",
    newValue: {
      branchId: 4,
      branchName: "District 1",
      posRevenue: 10000,
      onlineRevenue: 20000,
      posOrders: 2,
      onlineOrders: 3,
      faultyProducts: 1,
      pendingTransfers: 2,
      stocktakingDrafts: 1,
      submittedStocktakings: 1,
      orderStatusCounts: {
        SHIPPING: 2,
        UNKNOWN: 1,
      },
      note: "All good",
    },
  }]);
});

test("reporting repository owns scope queries without importing god modules", async () => {
  const userQueries = [];
  const branchQueries = [];
  const repository = await loadModuleWithMocks(reportingRepositoryPath, {
    "@/config/prisma.js": {
      default: {
        user: {
          findUnique: async (query) => {
            userQueries.push(query);
            return { id: 9 };
          },
        },
        branch: {
          findMany: async (query) => {
            branchQueries.push(query);
            return [];
          },
        },
      },
    },
    "@/shared/constants/roles.js": {
      ROLES: {
        SYSTEM_ADMIN: "SYSTEM_ADMIN",
        OPERATIONS_MANAGER: "OPERATIONS_MANAGER",
        BOD: "BOD",
        PRODUCT_MANAGER: "PRODUCT_MANAGER",
        POS_STAFF: "POS_STAFF",
        CUSTOMER_SERVICE_STAFF: "CUSTOMER_SERVICE_STAFF",
        WAREHOUSE_STAFF: "WAREHOUSE_STAFF",
        TECHNICAL_STAFF: "TECHNICAL_STAFF",
        STORE_SUPERVISOR: "STORE_SUPERVISOR",
      },
    },
    "@/modules/reporting/domain/reporting.constants.js": {
      ACTIVE_FAULTY_STATUSES: ["PENDING"],
      POS_REVENUE_STATUSES: ["PAID"],
      WAREHOUSE_PROCESSING_ORDER_STATUSES: ["PREPARING"],
    },
    "@/modules/reporting/domain/reporting.normalizers.js": {
      decimalToNumber: Number,
    },
    "@/modules/reporting/repository/reporting-analytics.repository.js":
      {
        getBranchPerformanceReport: async () => [],
        getFaultyProductAnalytics: async () => ({}),
        getSlowMovingInventoryReport: async () => [],
        getStaffSalesReport: async () => [],
      },
    "@/modules/reporting/repository/reporting-history.repository.js":
      {
        getBodSummary: async () => ({}),
        listFaultyProductDecisionHistory: async () => [],
      },
    "@/modules/reporting/repository/reporting-notification.repository.js":
      {
        sendBranchReport: async () => ({}),
      },
    "@/modules/pos/repository/pos-order.repository.js": {
      listPosOrders: async () => [],
    },
    "@/modules/customer-care/repository/online-order.repository.js":
      {
        listOnlineOrders: async () => [],
      },
    "@/modules/inventory/repository/inventory-faulty.repository.js": {
      listFaultyProducts: async () => [],
    },
    "@/modules/inventory/repository/inventory-stocktaking.repository.js":
      {
        listStocktakings: async () => [],
      },
  });

  await repository.findUserScope(9);
  await repository.listBranchesByScope({ branchIds: [4] });

  assert.deepEqual(toPlain(userQueries), [{
    where: { id: 9 },
    select: {
      id: true,
      role: { select: { name: true } },
      branchStaffs: {
        select: { branchId: true, assignedAt: true },
        orderBy: { assignedAt: "desc" },
      },
      managedBranches: { select: { id: true } },
    },
  }]);
  assert.deepEqual(toPlain(branchQueries[0].where), {
    id: { in: [4] },
  });
  assert.equal(
    repository.deriveBranchIds({
      role: { name: "SYSTEM_ADMIN" },
    }),
    null,
  );
  assert.deepEqual(
    toPlain(
      repository.deriveBranchIds({
        role: { name: "STORE_SUPERVISOR" },
        branchStaffs: [{ branchId: 4 }, { branchId: 8 }],
      }),
    ),
    [4],
  );
});

test("reporting validation keeps legacy defaults and tolerant response extras", () => {
  assert.deepEqual(
    reportingSlowMovingInventoryQuerySchema.parse({}),
    { daysWithoutMovement: 30, limit: 50 },
  );
  assert.deepEqual(
    reportingBranchReportSendBodySchema.parse({ note: "  Ready  " }),
    { note: "Ready" },
  );
  const result = reportingStaffSalesDataSchema.parse([{
    staffId: 9,
    staffName: "Staff",
    email: "staff@example.test",
    branch: { id: 4, name: "District 1" },
    totalOrders: 2,
    totalUnits: 3,
    totalRevenue: 20000,
    lastOrderAt: "2026-07-29T00:00:00.000Z",
    legacyMetric: 99,
  }]);
  assert.equal(result[0].legacyMetric, 99);
});

test("reporting module has no dependency on workbench god service or repository", async () => {
  async function walk(currentPath) {
    const entries = await readdir(currentPath, { withFileTypes: true });
    const files = [];
    for (const entry of entries) {
      const absolutePath = path.join(currentPath, entry.name);
      if (entry.isDirectory()) {
        files.push(...await walk(absolutePath));
      } else if (entry.name.endsWith(".js")) {
        files.push(absolutePath);
      }
    }
    return files;
  }

  const source = (
    await Promise.all(
      (await walk(reportingModuleDirectory)).map((file) =>
        readFile(file, "utf8")),
    )
  ).join("\n");

  assert.doesNotMatch(
    source,
    /modules\/workbench\/service\/workbench\.service\.js/,
  );
  assert.doesNotMatch(
    source,
    /modules\/workbench\/repository\/workbench\.repository\.js/,
  );
});
