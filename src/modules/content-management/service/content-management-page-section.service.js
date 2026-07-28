import * as repo from "@/modules/content-management/repository/content-management.repository.js";
import { ALLOWED_SECTION_KEYS } from "@/modules/content-management/validation/content-management.validation.js";

import {
  publishContentEvent,
  recordContentAudit,
} from "./content-management.shared.js";

async function listPageSections(query) {
  const sections = await repo.findPageSections(query);
  return sections.map(formatPageSection);
}

async function getPageSection(key) {
  assertAllowedSectionKey(key);
  const section = await repo.findPageSectionByKey(key);
  if (!section) {
    throw { status: 404, code: "PAGE_SECTION_NOT_FOUND", message: "Page section not found" };
  }
  return formatPageSection(section);
}

async function updatePageSection(key, input, actor) {
  assertAllowedSectionKey(key);
  const currentSection = await repo.findPageSectionByKey(key);
  const section = await repo.upsertPageSection(key, input);
  await recordContentAudit(actor, "page-section.update", `Updated page section ${key}`, currentSection ? formatPageSection(currentSection) : null, formatPageSection(section));
  publishContentEvent("content.section.updated", { sectionKey: key, pageKey: section.page.key, action: "update" }, actor);
  return formatPageSection(section);
}

function assertAllowedSectionKey(key) {
  if (!ALLOWED_SECTION_KEYS.includes(key)) {
    throw {
      status: 400,
      code: "SECTION_KEY_NOT_ALLOWED",
      message: "Page section key is not allowed",
      details: { allowedSectionKeys: ALLOWED_SECTION_KEYS },
    };
  }
}

function formatPageSection(section) {
  const mediaByRole = Object.fromEntries(section.media.map((item) => [item.role, item]));
  return {
    id: section.id,
    key: `${section.page.key}.${section.sectionKey}`,
    pageKey: section.page.key,
    sectionKey: section.sectionKey,
    eyebrow: section.eyebrow,
    title: section.title,
    subtitle: section.subtitle,
    description: section.description,
    ctaLabel: section.ctaLabel,
    ctaHref: section.ctaHref,
    imageUrl: mediaByRole.image?.url || null,
    videoUrl: mediaByRole.video?.url || null,
    posterUrl: mediaByRole.video?.posterUrl || null,
    sortOrder: section.sortOrder,
    status: section.isActive ? "ACTIVE" : "INACTIVE",
    items: section.items,
    media: section.media,
  };
}

export {
  getPageSection,
  listPageSections,
  updatePageSection,
};

