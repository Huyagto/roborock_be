import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const servicePath = path.join(
  directory,
  "../src/modules/support/service/support-assistant.service.js",
);

async function loadSupportAssistant() {
  return loadModuleWithMocks(servicePath, {
    "../repository/support-assistant.repository.js": {
      listCustomerOrdersForAssistant: async () => [],
    },
    "../ports/support-integrations.ports.js": {
      supportIntegrations: {
        analyzeSupportMessageWithOpenAI: async () => null,
      },
    },
    "@/config/env.js": { default: { SUPPORT_ASSISTANT_AI_MODE: "DISABLED" } },
    "@/shared/constants/roles.js": {
      ROLES: { CUSTOMER_SERVICE_STAFF: "CUSTOMER_SERVICE_STAFF", TECHNICAL_STAFF: "TECHNICAL_STAFF" },
    },
    "@/shared/utils/pagination.js": {
      pagination: () => ({}),
    },
  });
}

test("warranty support asks for order and product before a ticket can be created", async () => {
  const service = await loadSupportAssistant();

  const result = await service.analyzeSupportAssistant(7, {
    message: "Tôi muốn bảo hành robot của mình",
  });

  assert.equal(result.intent, "WARRANTY");
  assert.equal(result.shouldCreateTicket, false);
  assert.equal(result.recommendedAction, "ASK_FOLLOW_UP");
  assert.equal(result.needsMoreInfo, true);
  assert.ok(result.missingFields.includes("ORDER_REFERENCE"));
  assert.ok(result.missingFields.includes("PURCHASE_TIME"));
});
