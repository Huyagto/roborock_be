import assert from "node:assert/strict";
import test from "node:test";

import { CHAT_INTENTS } from "../src/modules/chat/domain/chat.intent.js";
import { buildFallbackAnswer } from "../src/modules/chat/service/chat-response-builder.js";
import {
  buildProductRecommendationProfile,
  rankProductRecommendations,
} from "../src/modules/chat/service/chat-product-recommendation.service.js";

const catalog = [
  {
    id: 1,
    name: "Roborock Q7 Pro Max+",
    slug: "roborock-q7-pro-max-plus",
    priceOnline: "7990000",
    category: { slug: "robot-hut-bui", name: "Robot Hút Bụi" },
    shortDescription: "Robot hút bụi lau nhà có dock tự đổ bụi.",
    features: [
      "Chổi chính chống rối kép, phù hợp nhà có thú cưng.",
      "Tự động tăng lực hút trên thảm.",
      "Dock sạc tự động đổ bụi.",
    ],
    specifications: [{ label: "Diện tích sử dụng", detail: "~220 m²" }],
  },
  {
    id: 2,
    name: "Roborock Saros 20",
    slug: "roborock-saros-20",
    priceOnline: "32990000",
    category: { slug: "robot-hut-bui", name: "Robot Hút Bụi" },
    shortDescription: "Robot cao cấp.",
    features: [
      "Nhận diện và tránh thú cưng.",
      "Làm sạch thảm dày.",
      "Dock cấp xả nước tự động.",
    ],
    specifications: [{ label: "Diện tích sử dụng", detail: "~250 m²" }],
  },
  {
    id: 3,
    name: "Bộ giẻ lau thay thế",
    slug: "bo-gie-lau",
    priceOnline: "390000",
    category: { slug: "phu-kien", name: "Phụ Kiện" },
    shortDescription: "Phụ kiện thay thế.",
    features: [],
    specifications: [],
  },
];

test("product recommender ranks an in-budget robot for pets, hair and carpets", () => {
  const profile = buildProductRecommendationProfile(
    "Tư vấn robot cho căn hộ 70m2 có chó mèo, nhiều tóc, có thảm, ngân sách dưới 10 triệu",
  );
  const recommendations = rankProductRecommendations(catalog, profile);

  assert.equal(profile.maxPrice, 10_000_000);
  assert.equal(profile.productType, "ROBOT");
  assert.equal(recommendations[0].id, 1);
  assert.ok(recommendations[0].recommendationReasons.some((reason) => /ngân sách/i.test(reason)));
  assert.ok(recommendations[0].recommendationReasons.some((reason) => /thú cưng|tóc/i.test(reason)));
  assert.equal(recommendations[0].href, "/products/robot-hut-bui/roborock-q7-pro-max-plus");
});

test("fallback answer turns grounded recommendations into direct product actions", () => {
  const recommendations = rankProductRecommendations(
    catalog,
    buildProductRecommendationProfile("Tư vấn robot dưới 10 triệu cho nhà có thú cưng"),
  );
  const draft = buildFallbackAnswer({
    intent: CHAT_INTENTS.PRODUCT_ADVICE,
    message: "Tư vấn robot dưới 10 triệu cho nhà có thú cưng",
    authenticated: false,
    toolContext: {
      knowledgeResults: [],
      products: [],
      productComparison: [],
      recommendations,
    },
  });

  assert.match(draft.answer, /Roborock Q7 Pro Max\+/);
  assert.ok(draft.actions.some((action) => action.value === "/products/robot-hut-bui/roborock-q7-pro-max-plus"));
});
