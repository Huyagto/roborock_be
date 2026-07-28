import { recordAudit } from "@/shared/audit/audit.service.js";
import { publishToRole } from "@/shared/realtime/event-bus.js";

const PRODUCT_FIELDS = [
  "name",
  "slug",
  "sku",
  "brand",
  "badge",
  "shortDescription",
  "description",
  "features",
  "specifications",
  "priceOnline",
  "pricePos",
  "categoryId",
  "warrantyMonths",
  "metaTitle",
  "metaDescription",
  "status",
  "displayStatus",
  "isFeatured",
  "sortOrder",
];

const CATEGORY_FIELDS = [
  "name",
  "slug",
  "description",
  "imageUrl",
  "heroImageUrl",
  "heroAlt",
  "sortOrder",
  "status",
  "parentId",
];

const BANNER_FIELDS = [
  "pageKey",
  "title",
  "subtitle",
  "ctaText",
  "ctaLink",
  "alt",
  "sortOrder",
  "status",
  "startAt",
  "endAt",
];

const VIDEO_FIELDS = [
  "pageKey",
  "sectionKey",
  "title",
  "description",
  "videoUrl",
  "posterUrl",
  "autoplay",
  "muted",
  "loop",
  "sortOrder",
  "status",
];

function pick(input, fields) {
  return fields.reduce((data, field) => {
    if (input[field] !== undefined) data[field] = input[field];
    return data;
  }, {});
}

function skuFromSlug(slug) {
  return String(slug || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/g, "");
}

async function recordContentAudit(actor, action, description, oldValue, newValue) {
  await recordAudit({
    userId: actor?.userId,
    module: "content-management",
    action,
    description,
    oldValue,
    newValue,
    ipAddress: actor?.ipAddress,
  });
}

function publishContentEvent(type, data, actor, scope = {}) {
  publishToRole("PRODUCT_MANAGER", type, data, actor, scope);
  publishToRole("SYSTEM_ADMIN", type, data, actor, scope);
}

export {
  BANNER_FIELDS,
  CATEGORY_FIELDS,
  PRODUCT_FIELDS,
  VIDEO_FIELDS,
  pick,
  publishContentEvent,
  recordContentAudit,
  skuFromSlug,
};
