import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const repositoryPath = path.join(
  directory,
  "../src/modules/access-management/repository/access-management.repository.js",
);

function toPlain(value) {
  return JSON.parse(JSON.stringify(value));
}

async function loadAccessRepository(prisma) {
  return loadModuleWithMocks(repositoryPath, {
    "@/config/prisma.js": { default: prisma },
    "@/shared/constants/roles.js": {
      BACKOFFICE_ROLE_VALUES: ["SYSTEM_ADMIN", "STORE_SUPERVISOR"],
      ROLE_VALUES: ["SYSTEM_ADMIN", "STORE_SUPERVISOR", "CUSTOMER"],
    },
  });
}

test("backoffice user listing excludes customer roles while preserving explicit filters", async () => {
  let query;
  const repository = await loadAccessRepository({
    user: {
      findMany: async (input) => {
        query = toPlain(input);
        return [];
      },
    },
  });

  await repository.listUsers({
    search: "alice",
    status: "ACTIVE",
    roleName: "STORE_SUPERVISOR",
  });

  assert.deepEqual(query.where, {
    deletedAt: null,
    role: {
      name: {
        in: ["SYSTEM_ADMIN", "STORE_SUPERVISOR"],
        equals: "STORE_SUPERVISOR",
      },
    },
    status: "ACTIVE",
    OR: [
      { fullName: { contains: "alice", mode: "insensitive" } },
      { email: { contains: "alice", mode: "insensitive" } },
    ],
  });
});

test("replacing role permissions clears previous mappings before inserting unique assignments", async () => {
  const operations = [];
  const repository = await loadAccessRepository({
    rolePermission: {
      deleteMany: (query) => {
        operations.push({ type: "deleteMany", query: toPlain(query) });
        return { type: "deleteMany" };
      },
      createMany: (query) => {
        operations.push({ type: "createMany", query: toPlain(query) });
        return { type: "createMany" };
      },
    },
    $transaction: async (steps) => {
      operations.push({ type: "transaction", steps });
    },
    role: {
      findFirst: async () => ({ id: 4, name: "STORE_SUPERVISOR", permissions: [] }),
    },
  });

  const role = await repository.replaceRolePermissions(4, [11, 12]);

  assert.equal(role.id, 4);
  assert.deepEqual(operations.slice(0, 2), [
    { type: "deleteMany", query: { where: { roleId: 4 } } },
    {
      type: "createMany",
      query: {
        skipDuplicates: true,
        data: [
          { roleId: 4, permissionId: 11 },
          { roleId: 4, permissionId: 12 },
        ],
      },
    },
  ]);
  assert.equal(operations[2].type, "transaction");
});
