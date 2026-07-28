import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const repositoryPath = path.join(
  directory,
  "../src/modules/access-management/repository/access-management-branches.repository.js",
);

test("creating a branch initializes zero inventory for every sellable product", async () => {
  const inventoryWrites = [];
  const createdBranch = {
    id: 9,
    name: "Test Branch",
    warehouses: [{ id: 41, name: "Test Warehouse", type: "BRANCH" }],
  };
  const tx = {
    branch: { create: async () => createdBranch },
    product: {
      findMany: async (args) => {
        assert.deepEqual(JSON.parse(JSON.stringify(args.where)), {
          deletedAt: null,
          status: "ACTIVE",
          displayStatus: { in: ["ACTIVE", "OUT_OF_STOCK"] },
        });
        return [{ id: 3 }, { id: 8 }];
      },
    },
    inventory: {
      createMany: async (args) => {
        inventoryWrites.push(args);
        return { count: args.data.length };
      },
    },
  };
  const prisma = { $transaction: async (callback) => callback(tx) };
  const repository = await loadModuleWithMocks(repositoryPath, {
    "@/config/prisma.js": { default: prisma },
  });

  const result = await repository.createBranch({ name: "Test Branch", status: "ACTIVE" });

  assert.equal(result.id, 9);
  assert.deepEqual(JSON.parse(JSON.stringify(inventoryWrites)), [{
    data: [
      { warehouseId: 41, productId: 3, availableQuantity: 0 },
      { warehouseId: 41, productId: 8, availableQuantity: 0 },
    ],
    skipDuplicates: true,
  }]);
});