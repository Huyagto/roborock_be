import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const repositoryPath = path.join(
  directory,
  "../src/modules/workbench/repository/customer/workbench-customer-care.repository.js",
);

function toPlain(value) {
  return JSON.parse(JSON.stringify(value));
}

async function loadCustomerCareRepository(prisma) {
  return loadModuleWithMocks(repositoryPath, {
    "@/config/prisma.js": { default: prisma },
    "@/shared/constants/roles.js": {
      ROLES: { CUSTOMER: "CUSTOMER" },
    },
    "@/modules/workbench/repository/workbench.selectors.js": {
      CUSTOMER_CONTACT_SELECT: { id: true },
    },
    "@/modules/workbench/repository/workbench.repository.constants.js": {
      POS_REVENUE_STATUSES: ["PAID", "COMPLETED"],
    },
  });
}

test("customer listing searches name, email, and profile phone while excluding deleted accounts", async () => {
  let query;
  const repository = await loadCustomerCareRepository({
    user: {
      findMany: async (input) => {
        query = toPlain(input);
        return [];
      },
    },
  });

  const customers = await repository.listCustomers({ search: "0900" });

  assert.deepEqual(customers, []);
  assert.deepEqual(query.where, {
    role: { name: "CUSTOMER" },
    deletedAt: null,
    OR: [
      { fullName: { contains: "0900", mode: "insensitive" } },
      { email: { contains: "0900", mode: "insensitive" } },
      {
        profiles: {
          some: {
            phone: { contains: "0900", mode: "insensitive" },
          },
        },
      },
    ],
  });
});
