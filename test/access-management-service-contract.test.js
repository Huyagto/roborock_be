import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const servicePath = path.join(
  directory,
  "../src/modules/access-management/service/access-management.service.js",
);

const toPlain = (value) => JSON.parse(JSON.stringify(value));

function createUser({
  id = 7,
  email = "staff@example.com",
  roleName = "POS_STAFF",
  status = "ACTIVE",
  branchStaffs = [],
} = {}) {
  return {
    id,
    fullName: "Staff User",
    email,
    status,
    role: { id: 4, name: roleName },
    branchStaffs,
  };
}

async function loadAccessService({ repoOverrides = {}, events = {} } = {}) {
  const repo = {
    listRoles: async () => [],
    getRole: async () => null,
    findRoleByName: async () => null,
    createRole: async () => null,
    listPermissions: async () => [],
    findPermissionsByKeys: async () => [],
    replaceRolePermissions: async () => null,
    listUsers: async () => [],
    updateUserRole: async () => null,
    createUser: async () => null,
    updateUserProfile: async () => null,
    replaceUserBranches: async () => null,
    getUserWithRole: async () => null,
    findBranchesByIds: async () => [],
    listAuditLogs: async () => ({ items: [], total: 0 }),
    listBranchesDetailed: async () => [],
    getBranch: async () => null,
    findBranchByManagerId: async () => null,
    createBranch: async () => null,
    updateBranch: async () => null,
    listLoginLogs: async () => ({ items: [], total: 0 }),
    listPublicTables: async () => [],
    listTableDependencies: async () => [],
    listTableRows: async () => [],
    truncateTables: async () => null,
    insertTableRow: async () => null,
    syncTableSequence: async () => null,
    ...repoOverrides,
  };
  const audits = [];
  const roleEvents = [];
  const userEvents = [];

  const service = await loadModuleWithMocks(servicePath, {
    "@/modules/access-management/repository/access-management.repository.js": repo,
    bcryptjs: { default: { hash: async (value) => `hashed:${value}` } },
    "@/config/env.js": { default: { BCRYPT_SALT_ROUNDS: 10 } },
    "@/shared/cache/memory-cache.js": {
      invalidate: () => undefined,
      invalidatePrefix: () => undefined,
      remember: async (_key, compute) => compute(),
    },
    "node:fs/promises": {
      mkdir: async () => null,
      readFile: async () => "{}",
      readdir: async () => [],
      stat: async () => ({ size: 0, birthtime: new Date(), mtime: new Date() }),
      writeFile: async () => null,
    },
    "node:path": { default: path },
    "@/shared/realtime/event-bus.js": {
      getOnlineUserIds: async () => new Set(),
      publishToRole: (...args) => roleEvents.push(toPlain(args)),
      publishToUser: (...args) => userEvents.push(toPlain(args)),
    },
    "@/shared/audit/audit.service.js": {
      recordAudit: async (entry) => audits.push(toPlain(entry)),
    },
    "@/shared/system/error-log.service.js": { readErrorLogs: async () => [] },
    "@/shared/utils/pagination.js": {
      pagination: (page, limit, total) => ({ page, limit, total }),
    },
    "@/shared/constants/roles.js": {
      LEVEL_1_ROLE_VALUES: [
        "POS_STAFF",
        "CUSTOMER_SERVICE_STAFF",
        "TECHNICAL_STAFF",
        "WAREHOUSE_STAFF",
      ],
      ROLE_VALUES: [
        "SYSTEM_ADMIN",
        "BOD",
        "PRODUCT_MANAGER",
        "OPERATIONS_MANAGER",
        "STORE_SUPERVISOR",
        "POS_STAFF",
        "CUSTOMER_SERVICE_STAFF",
        "TECHNICAL_STAFF",
        "WAREHOUSE_STAFF",
        "CUSTOMER",
      ],
      ROLES: {
        SYSTEM_ADMIN: "SYSTEM_ADMIN",
        BOD: "BOD",
        PRODUCT_MANAGER: "PRODUCT_MANAGER",
        OPERATIONS_MANAGER: "OPERATIONS_MANAGER",
        STORE_SUPERVISOR: "STORE_SUPERVISOR",
        POS_STAFF: "POS_STAFF",
        CUSTOMER_SERVICE_STAFF: "CUSTOMER_SERVICE_STAFF",
        TECHNICAL_STAFF: "TECHNICAL_STAFF",
        WAREHOUSE_STAFF: "WAREHOUSE_STAFF",
        CUSTOMER: "CUSTOMER",
      },
      STANDARD_ROLE_ORDER: [
        "SYSTEM_ADMIN",
        "BOD",
        "PRODUCT_MANAGER",
        "OPERATIONS_MANAGER",
        "STORE_SUPERVISOR",
        "POS_STAFF",
        "CUSTOMER_SERVICE_STAFF",
        "TECHNICAL_STAFF",
        "WAREHOUSE_STAFF",
        "CUSTOMER",
      ],
    },
  });

  return { service, audits, roleEvents, userEvents };
}

test("cannot remove the last active System Admin through a role change", async () => {
  let roleUpdates = 0;
  const systemAdmin = createUser({ id: 9, roleName: "SYSTEM_ADMIN" });
  const { service } = await loadAccessService({
    repoOverrides: {
      getRole: async () => ({ id: 2, name: "BOD", permissions: [] }),
      listUsers: async () => [systemAdmin],
      updateUserRole: async () => {
        roleUpdates += 1;
        return null;
      },
    },
  });

  await assert.rejects(
    () => service.updateUserRole(9, { roleId: 2 }, { userId: 1 }),
    (error) => error?.code === "SYSTEM_ADMIN_SAFETY_GUARD",
  );
  assert.equal(roleUpdates, 0);
});

test("creating staff requires exactly one active branch and persists that assignment", async () => {
  const createdUser = createUser({ id: 22, branchStaffs: [] });
  const assignedUser = createUser({
    id: 22,
    branchStaffs: [{ branch: { id: 4, name: "Branch 4" } }],
  });
  const branchReplacements = [];
  const { service, audits } = await loadAccessService({
    repoOverrides: {
      getRole: async () => ({ id: 4, name: "POS_STAFF", permissions: [] }),
      listUsers: async () => [],
      findBranchesByIds: async (branchIds) => branchIds.map((id) => ({ id })),
      createUser: async (payload) => {
        assert.equal(payload.email, "staff@example.com");
        assert.equal(payload.password, "hashed:secret");
        return createdUser;
      },
      replaceUserBranches: async (userId, branchIds) => {
        branchReplacements.push({ userId, branchIds: toPlain(branchIds) });
        return assignedUser;
      },
    },
  });

  const result = await service.createUser(
    {
      fullName: "Staff User",
      email: " STAFF@EXAMPLE.COM ",
      password: "secret",
      roleId: 4,
      status: "ACTIVE",
      branchIds: [4],
    },
    { userId: 1 },
  );

  assert.deepEqual(branchReplacements, [{ userId: 22, branchIds: [4] }]);
  assert.equal(result.email, "staff@example.com");
  assert.equal(result.branches[0].id, 4);
  assert.equal(audits.at(-1).action, "user.create");
});

test("branch-scoped staff cannot be assigned to multiple branches", async () => {
  const user = createUser({ id: 22, roleName: "POS_STAFF" });
  let replacements = 0;
  const { service } = await loadAccessService({
    repoOverrides: {
      getUserWithRole: async () => user,
      replaceUserBranches: async () => {
        replacements += 1;
        return user;
      },
    },
  });

  await assert.rejects(
    () => service.replaceUserBranches(22, { branchIds: [4, 5] }, { userId: 1 }),
    (error) => error?.code === "VALIDATION_ERROR" && error?.details?.requiredCount === 1,
  );
  assert.equal(replacements, 0);
});

test("a branch manager must be a Supervisor before branch creation", async () => {
  let branchCreates = 0;
  const { service } = await loadAccessService({
    repoOverrides: {
      getUserWithRole: async () => createUser({ id: 12, roleName: "POS_STAFF" }),
      findBranchByManagerId: async () => null,
      createBranch: async () => {
        branchCreates += 1;
        return null;
      },
    },
  });

  await assert.rejects(
    () => service.createBranch({ name: "Branch 1", managerId: 12 }, { userId: 1 }),
    (error) => error?.code === "INVALID_BRANCH_MANAGER",
  );
  assert.equal(branchCreates, 0);
});
