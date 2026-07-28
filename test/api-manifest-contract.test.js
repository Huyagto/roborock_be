import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  DEFAULT_OUTPUT_PATH,
  createApiManifest,
  serializeApiManifest,
} from "../scripts/generate-api-manifest.mjs";
import {
  catalogCategoryDetailDataSchema,
  catalogProductListDataSchema,
} from "../src/modules/catalog/validation/catalog-storefront.validation.js";

test("API manifest is deterministic and exposes traceable operations", () => {
  const first = createApiManifest();
  const second = createApiManifest();

  assert.equal(serializeApiManifest(first), serializeApiManifest(second));
  assert.match(first.sourceHash, /^sha256:[a-f0-9]{64}$/);
  assert.equal(Object.hasOwn(first, "generatedAt"), false);
  assert.equal(first.basePath, "/api");
  assert.ok(first.operations.length >= 20);

  assert.deepEqual(
    first.operations
      .filter(({ owner }) => ["cart", "catalog", "orders"].includes(owner))
      .map(
      ({ operationId, owner, audience, auth, method, path }) => ({
        operationId,
        owner,
        audience,
        auth,
        method,
        path,
      }),
    ),
    [
      {
        operationId: "cart.storefront.clear",
        owner: "cart",
        audience: "storefront",
        auth: "customer",
        method: "DELETE",
        path: "/cart",
      },
      {
        operationId: "cart.storefront.get",
        owner: "cart",
        audience: "storefront",
        auth: "customer",
        method: "GET",
        path: "/cart",
      },
      {
        operationId: "cart.storefront.items.add",
        owner: "cart",
        audience: "storefront",
        auth: "customer",
        method: "POST",
        path: "/cart/items",
      },
      {
        operationId: "cart.storefront.items.remove",
        owner: "cart",
        audience: "storefront",
        auth: "customer",
        method: "DELETE",
        path: "/cart/items/{productId}",
      },
      {
        operationId: "cart.storefront.items.update",
        owner: "cart",
        audience: "storefront",
        auth: "customer",
        method: "PATCH",
        path: "/cart/items",
      },
      {
        operationId: "catalog.storefront.categories.getBySlug",
        owner: "catalog",
        audience: "storefront",
        auth: "public",
        method: "GET",
        path: "/client/categories/{slug}",
      },
      {
        operationId: "catalog.storefront.categories.list",
        owner: "catalog",
        audience: "storefront",
        auth: "public",
        method: "GET",
        path: "/client/categories",
      },
      {
        operationId: "catalog.storefront.products.getBySlug",
        owner: "catalog",
        audience: "storefront",
        auth: "public",
        method: "GET",
        path: "/client/products/{slug}",
      },
      {
        operationId: "catalog.storefront.products.list",
        owner: "catalog",
        audience: "storefront",
        auth: "public",
        method: "GET",
        path: "/client/products",
      },
      {
        operationId: "orders.storefront.create",
        owner: "orders",
        audience: "storefront",
        auth: "customer",
        method: "POST",
        path: "/client/orders",
      },
      {
        operationId: "orders.storefront.getById",
        owner: "orders",
        audience: "storefront",
        auth: "customer",
        method: "GET",
        path: "/client/orders/{id}",
      },
      {
        operationId: "orders.storefront.list",
        owner: "orders",
        audience: "storefront",
        auth: "customer",
        method: "GET",
        path: "/client/orders",
      },
      {
        operationId: "orders.storefront.listMine",
        owner: "orders",
        audience: "storefront",
        auth: "customer",
        method: "GET",
        path: "/client/orders/me",
      },
    ],
  );

  const operationsById = Object.fromEntries(
    first.operations.map((operation) => [operation.operationId, operation]),
  );
  assert.deepEqual(
    operationsById["catalog.storefront.categories.getBySlug"].request.params,
    { $ref: "#/schemas/CatalogSlugParams" },
  );
  assert.deepEqual(
    operationsById["catalog.storefront.products.list"].response.data,
    { $ref: "#/schemas/CatalogProductListData" },
  );
  assert.deepEqual(
    operationsById["orders.storefront.create"].request.body,
    { $ref: "#/schemas/OrdersStorefrontCreateBody" },
  );
  assert.equal(
    operationsById["orders.storefront.create"].response.status,
    201,
  );
  assert.equal(
    operationsById["payment.storefront.vnpay.create"].path,
    "/payment/vnpay/create",
  );
  assert.equal(
    operationsById["payment.operations.reconciliationRuns.list"].auth,
    "permissions:audit_log.read|workflow.approve",
  );
  assert.deepEqual(
    operationsById["support.storefront.tickets.create"].request.body,
    { $ref: "#/schemas/SupportStorefrontTicketCreateBody" },
  );
  assert.equal(
    operationsById[
      "support.storefront.tickets.getByReference"
    ].auth,
    "permission:warranty.read_self",
  );
  assert.equal(
    operationsById[
      "support.storefront.tickets.attachments.upload"
    ].response.status,
    201,
  );
  assert.equal(
    operationsById["support.storefront.assistant.analyze"].path,
    "/client/support-assistant/analyze",
  );
  assert.ok(first.schemas.CartStorefrontAddItemBody);
  assert.ok(first.schemas.CartStorefrontData);
  assert.ok(first.schemas.CartStorefrontProductIdParams);
  assert.ok(first.schemas.CartStorefrontUpdateItemBody);
  assert.ok(first.schemas.CatalogCategoryListData);
  assert.ok(first.schemas.CatalogProductDetailData);
  assert.ok(first.schemas.CatalogProductListQuery);
  assert.ok(first.schemas.CatalogSlugParams);
  assert.ok(first.schemas.OrdersStorefrontCreateBody);
  assert.ok(first.schemas.OrdersStorefrontCreateData);
  assert.ok(first.schemas.OrdersStorefrontDetailData);
  assert.ok(first.schemas.OrdersStorefrontIdParams);
  assert.ok(first.schemas.OrdersStorefrontListData);
  assert.ok(first.schemas.OrdersStorefrontListQuery);
  assert.ok(first.schemas.PaymentCreateBody);
  assert.ok(first.schemas.PaymentReconciliationData);
  assert.ok(first.schemas.PaymentVnpayReturnData);
  assert.ok(first.schemas.SupportStorefrontAssistantAnalyzeBody);
  assert.ok(first.schemas.SupportStorefrontAssistantAnalyzeData);
  assert.ok(
    first.schemas.SupportStorefrontAssistantTicketCreateData,
  );
  assert.ok(first.schemas.SupportStorefrontAttachmentListData);
  assert.ok(first.schemas.SupportStorefrontTicketCreateBody);
  assert.ok(first.schemas.SupportStorefrontTicketCreateData);
  assert.ok(first.schemas.SupportStorefrontTicketDetailData);
  assert.ok(first.schemas.SupportStorefrontTicketIdParams);
  assert.ok(first.schemas.SupportStorefrontTicketListData);
  assert.ok(first.schemas.SupportStorefrontTicketListQuery);
  assert.ok(first.schemas.SupportStorefrontTicketReferenceParams);
});

test("committed API manifest matches the registered contract sources", async () => {
  const committed = await readFile(DEFAULT_OUTPUT_PATH, "utf8");
  assert.equal(committed, serializeApiManifest());
});

test("catalog wire schemas enforce core fields while tolerating legacy extras", () => {
  const products = catalogProductListDataSchema.parse({
    items: [{
      id: 10,
      name: "Roborock Q10 PF",
      slug: "roborock-q10-pf",
      priceOnline: "5990000.00",
      category: { id: 2, name: "Robot hút bụi", slug: "robot-hut-bui" },
      legacyPresentationField: "kept",
    }],
    pagination: { total: 1, page: 1, limit: 12, totalPages: 1 },
    legacyEnvelopeData: true,
  });
  const category = catalogCategoryDetailDataSchema.parse({
    id: 2,
    name: "Robot hút bụi",
    slug: "robot-hut-bui",
    heroImageUrl: null,
    children: [],
  });

  assert.equal(products.items[0].legacyPresentationField, "kept");
  assert.equal(products.legacyEnvelopeData, true);
  assert.deepEqual(category.children, []);
  assert.throws(
    () =>
      catalogProductListDataSchema.parse({
        items: [{ id: 10, name: "Missing slug", priceOnline: 1 }],
        pagination: { total: 1, page: 1, limit: 12, totalPages: 1 },
      }),
    /slug/,
  );
});
