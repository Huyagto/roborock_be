import * as service from "@/modules/content-management/service/content-management.service.js";
import { actorFrom, created, ok } from "./content-controller.helpers.js";

async function listBanners(req, res, next) {
  try {
    return ok(res, "Banners retrieved successfully", await service.listBanners(req.validated));
  } catch (err) {
    next(err);
  }
}

async function getBanner(req, res, next) {
  try {
    return ok(res, "Banner retrieved successfully", await service.getBanner(req.params.id));
  } catch (err) {
    next(err);
  }
}

async function createBanner(req, res, next) {
  try {
    return created(res, "Banner created successfully", await service.createBanner(req.validated, req.files, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function updateBanner(req, res, next) {
  try {
    return ok(res, "Banner updated successfully", await service.updateBanner(req.params.id, req.validated, req.files, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function deleteBanner(req, res, next) {
  try {
    return ok(res, "Banner deleted successfully", await service.deleteBanner(req.params.id, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function listVideos(req, res, next) {
  try {
    return ok(res, "Videos retrieved successfully", await service.listVideos(req.validated));
  } catch (err) {
    next(err);
  }
}

async function getVideo(req, res, next) {
  try {
    return ok(res, "Video retrieved successfully", await service.getVideo(req.params.id));
  } catch (err) {
    next(err);
  }
}

async function createVideo(req, res, next) {
  try {
    return created(res, "Video created successfully", await service.createVideo(req.validated, req.files, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function updateVideo(req, res, next) {
  try {
    return ok(res, "Video updated successfully", await service.updateVideo(req.params.id, req.validated, req.files, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

async function deleteVideo(req, res, next) {
  try {
    return ok(res, "Video deleted successfully", await service.deleteVideo(req.params.id, actorFrom(req)));
  } catch (err) {
    next(err);
  }
}

export {
  createBanner,
  createVideo,
  deleteBanner,
  deleteVideo,
  getBanner,
  getVideo,
  listBanners,
  listVideos,
  updateBanner,
  updateVideo,
};
