import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const repositoryPath = path.join(
  directory,
  "../src/modules/workbench/repository/workbench-customer.repository.js",
);

function toPlain(value) {
  return JSON.parse(JSON.stringify(value));
}

async function loadCustomerRepository({
  prisma,
  notifyRole = async () => undefined,
  notifyUsers = async () => undefined,
} = {}) {
  return loadModuleWithMocks(repositoryPath, {
    "@/config/prisma.js": { default: prisma },
    "@/shared/constants/roles.js": {
      ROLES: {
        CUSTOMER: "CUSTOMER",
        CUSTOMER_SERVICE_STAFF: "CUSTOMER_SERVICE_STAFF",
        TECHNICAL_STAFF: "TECHNICAL_STAFF",
      },
    },
    "@/modules/workbench/repository/workbench.normalizers.js": {
      normalizeTicketCustomer: (ticket) => ({ ...ticket, normalized: true }),
    },
    "@/modules/workbench/repository/workbench.selectors.js": {
      CUSTOMER_CONTACT_SELECT: { id: true },
      CUSTOMER_TICKET_WORKBENCH_SELECT: { id: true },
    },
    "@/modules/workbench/repository/workbench.repository.constants.js": {
      POS_REVENUE_STATUSES: ["PAID", "COMPLETED"],
    },
    "@/modules/workbench/repository/workbench-shared.repository.js": {
      notifyRole,
      notifyUsers,
    },
  });
}

test("ticket listing includes unassigned tickets only when explicitly requested", async () => {
  let query;
  const repository = await loadCustomerRepository({
    prisma: {
      customerTicket: {
        findMany: async (input) => {
          query = toPlain(input);
          return [];
        },
      },
    },
  });

  const tickets = await repository.listCustomerTickets({
    branchIds: [4],
    includeUnassigned: true,
    status: "OPEN",
  });

  assert.deepEqual(tickets, []);
  assert.deepEqual(query.where, {
    OR: [{ branchId: { in: [4] } }, { branchId: null }],
    status: "OPEN",
  });
});

test("ticket creation derives its branch from the linked online order and notifies service staff", async () => {
  const notifications = [];
  const repository = await loadCustomerRepository({
    prisma: {
      $transaction: async (callback) =>
        callback({
          order: {
            findUnique: async () => ({ branchId: 4 }),
          },
          customerTicket: {
            create: async (query) => ({
              id: 81,
              type: query.data.type,
              subject: query.data.subject,
              branch: { id: query.data.branchId, name: "District 1" },
              customer: { fullName: "Customer" },
            }),
          },
        }),
    },
    notifyRole: async (_db, input) => notifications.push(toPlain(input)),
  });

  const ticket = await repository.createCustomerTicket({
    customerId: 7,
    orderId: 51,
    type: "GENERAL",
    subject: "Need help",
    message: "Please contact me",
  });

  assert.equal(ticket.normalized, true);
  assert.deepEqual(notifications, [
    {
      roleName: "CUSTOMER_SERVICE_STAFF",
      branchId: 4,
      title: "Customer ticket #81",
      message: "Customer sent GENERAL: Need help",
    },
  ]);
});
