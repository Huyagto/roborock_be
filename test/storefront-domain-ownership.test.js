import assert from "node:assert/strict";
import test from "node:test";
import contentRouter from "../src/modules/content/routes/content-storefront.route.js";
import locationsRouter from "../src/modules/locations/routes/locations-storefront.route.js";
import notificationsRouter from "../src/modules/notifications/routes/notifications-storefront.route.js";
import supportRouter from "../src/modules/support/routes/support-storefront.route.js";

function listRouterOperations(router) {
  return router.stack
    .filter((layer) => layer.route)
    .flatMap((layer) =>
      Object.keys(layer.route.methods).map((method) => ({
        method,
        path: layer.route.path,
      })),
    );
}

test("storefront domains own every former client URL directly", () => {
  const supportPaths = new Set(
    listRouterOperations(supportRouter).map(
      ({ method, path }) => `${method} ${path}`,
    ),
  );

  assert.deepEqual(
    [...supportPaths].sort(),
    [
      "get /client/tickets",
      "get /client/tickets/:id/attachments",
      "get /client/tickets/:reference",
      "post /client/support-assistant/analyze",
      "post /client/support-assistant/tickets",
      "post /client/tickets",
      "post /client/tickets/:id/attachments",
    ],
  );

  const extractedOperations = [
    ...listRouterOperations(contentRouter),
    ...listRouterOperations(locationsRouter),
    ...listRouterOperations(notificationsRouter),
    ...listRouterOperations(supportRouter),
  ];
  assert.equal(extractedOperations.length, 16);
  assert.equal(
    extractedOperations.every(({ path }) => path.startsWith("/client/")),
    true,
  );
});
