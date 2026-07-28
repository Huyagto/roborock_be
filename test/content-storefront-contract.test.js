import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { contentStorefrontOperations } from "../src/modules/content/contract/content-storefront.contract.js";
import contentRouter from "../src/modules/content/routes/content-storefront.route.js";
import {
  contentBannerListDataSchema,
  contentBannerListQuerySchema,
  contentPageSectionDetailDataSchema,
  contentPageSectionKeyParamsSchema,
  contentVideoListDataSchema,
} from "../src/modules/content/validation/content-storefront.validation.js";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const contentControllerPath = path.join(
  directory,
  "../src/modules/content/controller/content-storefront.controller.js",
);
const contentRepositoryPath = path.join(
  directory,
  "../src/modules/content/repository/content-storefront.repository.js",
);
const contentServicePath = path.join(
  directory,
  "../src/modules/content/service/content-storefront.service.js",
);

function toPlain(value) {
  return JSON.parse(JSON.stringify(value));
}

function listContractOperations() {
  return [
    contentStorefrontOperations.banners.list,
    contentStorefrontOperations.videos.list,
    contentStorefrontOperations.pageSections.list,
    contentStorefrontOperations.pageSections.getByKey,
  ];
}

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

function createRawPageSection() {
  return {
    id: 17,
    pageId: 2,
    sectionKey: "hero",
    eyebrow: "Roborock",
    title: "Clean with confidence",
    subtitle: null,
    description: "Public storefront content",
    ctaLabel: "Khám phá",
    ctaHref: "/collections/robot-hut-bui",
    sortOrder: 1,
    page: { id: 2, key: "home", title: "Home" },
    items: [
      { id: 31, isActive: true, sortOrder: 1, title: "Visible" },
      { id: 32, isActive: false, sortOrder: 2, title: "Hidden" },
    ],
    media: [
      {
        id: 41,
        role: "image",
        mediaType: "IMAGE",
        url: "https://example.test/hero.webp",
        posterUrl: null,
        sortOrder: 1,
      },
      {
        id: 42,
        role: "video",
        mediaType: "VIDEO",
        url: "https://example.test/hero.mp4",
        posterUrl: "https://example.test/poster.webp",
        sortOrder: 2,
      },
    ],
  };
}

test("content storefront contract exposes four stable public operations", () => {
  assert.deepEqual(
    listContractOperations().map(
      ({ operationId, owner, audience, auth, method, path: routePath }) => ({
        operationId,
        owner,
        audience,
        auth,
        method,
        path: routePath,
      }),
    ),
    [
      {
        operationId: "content.storefront.banners.list",
        owner: "content",
        audience: "storefront",
        auth: "public",
        method: "get",
        path: "/client/banners",
      },
      {
        operationId: "content.storefront.videos.list",
        owner: "content",
        audience: "storefront",
        auth: "public",
        method: "get",
        path: "/client/videos",
      },
      {
        operationId: "content.storefront.pageSections.list",
        owner: "content",
        audience: "storefront",
        auth: "public",
        method: "get",
        path: "/client/page-sections",
      },
      {
        operationId: "content.storefront.pageSections.getByKey",
        owner: "content",
        audience: "storefront",
        auth: "public",
        method: "get",
        path: "/client/page-sections/:key",
      },
    ],
  );
});

test("content storefront router registers only its four full contract paths", () => {
  assert.deepEqual(
    listRouterOperations(contentRouter),
    listContractOperations().map(({ method, path: routePath }) => ({
      method,
      path: routePath,
    })),
  );
});

test("content service preserves cache keys, TTL and page-section presentation mapping", async () => {
  const repositoryCalls = [];
  const cacheCalls = [];
  const rawSection = createRawPageSection();
  const service = await loadModuleWithMocks(contentServicePath, {
    "@/modules/content/repository/content-storefront.repository.js": {
      findActiveBanners: async (query) => {
        repositoryCalls.push(["banners", query]);
        return [{ id: 1 }];
      },
      findActiveVideos: async (query) => {
        repositoryCalls.push(["videos", query]);
        return [{ id: 2 }];
      },
      findActivePageSections: async (query) => {
        repositoryCalls.push(["sections", query]);
        return [rawSection];
      },
      findActivePageSectionByKey: async (key) => {
        repositoryCalls.push(["section", key]);
        return key === "missing.section" ? null : rawSection;
      },
    },
    "@/shared/cache/memory-cache.js": {
      remember: async (key, loader, ttl) => {
        cacheCalls.push({ key, ttl });
        return loader();
      },
    },
  });

  await service.listBanners({ page: "home" });
  await service.listVideos({ pageKey: "home", sectionKey: "hero" });
  const sections = await service.listPageSections({ page: "home" });
  const section = await service.getPageSection("home.hero");

  assert.deepEqual(toPlain(repositoryCalls), [
    ["banners", { pageKey: "home" }],
    ["videos", { pageKey: "home", sectionKey: "hero" }],
    ["sections", { page: "home" }],
    ["section", "home.hero"],
  ]);
  assert.deepEqual(toPlain(cacheCalls), [
    { key: "client:banners:home", ttl: 60_000 },
    {
      key: 'client:videos:{"pageKey":"home","sectionKey":"hero"}',
      ttl: 60_000,
    },
    { key: 'client:page-sections:{"page":"home"}', ttl: 60_000 },
    { key: "client:page-section:home.hero", ttl: 60_000 },
  ]);
  assert.equal(sections[0].key, "home.hero");
  assert.deepEqual(
    sections[0].items.map(({ id }) => id),
    [31],
  );
  assert.equal(section.imageUrl, "https://example.test/hero.webp");
  assert.equal(section.videoUrl, "https://example.test/hero.mp4");
  assert.equal(section.posterUrl, "https://example.test/poster.webp");

  await assert.rejects(
    () => service.getPageSection("missing.section"),
    {
      status: 404,
      code: "PAGE_SECTION_NOT_FOUND",
      message: "Page section not found",
    },
  );
});

test("content repository keeps active, scheduling and page ownership filters", async () => {
  const calls = [];
  const repository = await loadModuleWithMocks(contentRepositoryPath, {
    "@/config/prisma.js": {
      default: {
        clientBanner: {
          findMany: async (query) => {
            calls.push(["banners", query]);
            return [];
          },
        },
        clientVideo: {
          findMany: async (query) => {
            calls.push(["videos", query]);
            return [];
          },
        },
        pageSection: {
          findMany: async (query) => {
            calls.push(["sections", query]);
            return [];
          },
          findFirst: async (query) => {
            calls.push(["section", query]);
            return null;
          },
        },
      },
    },
  });

  await repository.findActiveBanners({ pageKey: " home " });
  await repository.findActiveVideos({
    pageKey: " home ",
    sectionKey: "hero",
  });
  await repository.findActivePageSections({
    page: "home",
    pageKey: "ignored",
  });
  await repository.findActivePageSectionByKey("home.hero.primary");

  const bannerQuery = calls[0][1];
  assert.equal(bannerQuery.where.deletedAt, null);
  assert.equal(bannerQuery.where.status, "ACTIVE");
  assert.equal(bannerQuery.where.pageKey, "home");
  assert.equal(
    typeof bannerQuery.where.OR[1].startAt.lte.toISOString,
    "function",
  );
  assert.equal(
    typeof bannerQuery.where.AND[0].OR[1].endAt.gte.toISOString,
    "function",
  );
  assert.deepEqual(toPlain(bannerQuery.orderBy), [
    { sortOrder: "asc" },
    { createdAt: "desc" },
  ]);

  assert.deepEqual(toPlain(calls[1][1]), {
    where: {
      deletedAt: null,
      status: "ACTIVE",
      pageKey: "home",
      sectionKey: "hero",
    },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
  });
  assert.deepEqual(toPlain(calls[2][1]), {
    where: {
      page: { key: "home" },
      isActive: true,
    },
    include: {
      page: true,
      media: { orderBy: { sortOrder: "asc" } },
      items: { orderBy: { sortOrder: "asc" } },
    },
    orderBy: [{ pageId: "asc" }, { sortOrder: "asc" }],
  });
  assert.deepEqual(toPlain(calls[3][1]), {
    where: {
      sectionKey: "hero.primary",
      page: { key: "home" },
      isActive: true,
    },
    include: {
      page: true,
      media: { orderBy: { sortOrder: "asc" } },
      items: { orderBy: { sortOrder: "asc" } },
    },
  });
});

test("content controller preserves public cache headers and response messages", async () => {
  const serviceCalls = [];
  const responses = [];
  const headers = [];
  const controller = await loadModuleWithMocks(contentControllerPath, {
    "@/modules/content/service/content-storefront.service.js": {
      listBanners: async (query) => {
        serviceCalls.push(["banners", query]);
        return [];
      },
      listVideos: async (query) => {
        serviceCalls.push(["videos", query]);
        return [];
      },
      listPageSections: async (query) => {
        serviceCalls.push(["sections", query]);
        return [];
      },
      getPageSection: async (key) => {
        serviceCalls.push(["section", key]);
        return { key };
      },
    },
    "@/shared/responses/success.js": {
      default: (_res, status, message, data) => {
        responses.push({ status, message, data });
        return data;
      },
    },
  });
  const res = {
    set: (...args) => headers.push(args),
  };
  const nextCalls = [];

  await controller.listBanners(
    { validated: { page: "home" } },
    res,
    (error) => nextCalls.push(error),
  );
  await controller.listVideos(
    { validated: { pageKey: "home" } },
    res,
    (error) => nextCalls.push(error),
  );
  await controller.listPageSections(
    { validated: { page: "home" } },
    res,
    (error) => nextCalls.push(error),
  );
  await controller.getPageSection(
    {
      validated: { key: "home.hero" },
      params: { key: "ignored.by.contract" },
    },
    res,
    (error) => nextCalls.push(error),
  );

  assert.deepEqual(toPlain(serviceCalls), [
    ["banners", { page: "home" }],
    ["videos", { pageKey: "home" }],
    ["sections", { page: "home" }],
    ["section", "home.hero"],
  ]);
  assert.deepEqual(headers, Array.from({ length: 4 }, () => [
    "Cache-Control",
    "public, max-age=60, stale-while-revalidate=120",
  ]));
  assert.deepEqual(
    responses.map(({ status, message }) => ({ status, message })),
    [
      {
        status: 200,
        message: "Client banners retrieved successfully",
      },
      {
        status: 200,
        message: "Client videos retrieved successfully",
      },
      {
        status: 200,
        message: "Client page sections retrieved successfully",
      },
      {
        status: 200,
        message: "Client page section retrieved successfully",
      },
    ],
  );
  assert.deepEqual(nextCalls, []);
});

test("content schemas accept legacy request extras and retain response extras", () => {
  const query = contentBannerListQuerySchema.parse({
    page: "home",
    legacyPreview: true,
  });
  const params = contentPageSectionKeyParamsSchema.parse({
    key: "home.hero",
    legacyLocale: "vi",
  });
  const banners = contentBannerListDataSchema.parse([{
    id: 1,
    pageKey: "home",
    title: "Hero",
    desktopImageUrl: "https://example.test/hero.webp",
    sortOrder: 1,
    status: "ACTIVE",
    legacyBannerField: true,
  }]);
  const videos = contentVideoListDataSchema.parse([{
    id: 2,
    pageKey: "home",
    sectionKey: "hero",
    videoUrl: "https://example.test/hero.mp4",
    autoplay: true,
    muted: true,
    loop: true,
    sortOrder: 1,
    status: "ACTIVE",
    legacyVideoField: true,
  }]);
  const rawSection = createRawPageSection();
  const section = contentPageSectionDetailDataSchema.parse({
    ...rawSection,
    key: "home.hero",
    pageKey: "home",
    imageUrl: "https://example.test/hero.webp",
    videoUrl: "https://example.test/hero.mp4",
    posterUrl: "https://example.test/poster.webp",
    legacySectionField: true,
  });

  assert.deepEqual(query, { page: "home" });
  assert.deepEqual(params, { key: "home.hero" });
  assert.equal(banners[0].legacyBannerField, true);
  assert.equal(videos[0].legacyVideoField, true);
  assert.equal(section.legacySectionField, true);
  assert.throws(
    () =>
      contentVideoListDataSchema.parse([{
        id: 2,
        sectionKey: "hero",
        autoplay: true,
        muted: true,
        loop: true,
        sortOrder: 1,
        status: "ACTIVE",
      }]),
    /videoUrl/,
  );
});
