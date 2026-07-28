import * as service from "@/modules/content-management/service/content-management.service.js";
import { actorFrom, created, ok } from "./content-controller.helpers.js";

async function listPageSections(req, res, next) {
  try {
    return ok(res, "Page sections retrieved successfully", await service.listPageSections(req.validated));
  } catch (err) {
    next(err);
  }
}

async function getPageSection(req, res, next) {
  try {
    return ok(res, "Page section retrieved successfully", await service.getPageSection(req.params.key));
  } catch (err) {
    next(err);
  }
}

async function updatePageSection(req, res, next) {
  try {
    return ok(res, "Page section updated successfully", await service.updatePageSection(req.params.key, req.validated, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

export {
  getPageSection,
  listPageSections,
  updatePageSection,
};
