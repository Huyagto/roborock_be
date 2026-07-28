import * as repo from "@/modules/content-management/repository/content-management.repository.js";
import { uploadImage, uploadVideo } from "@/config/cloudinary.js";
import { pagination } from "@/shared/utils/pagination.js";

import {
  BANNER_FIELDS,
  pick,
  publishContentEvent,
  recordContentAudit,
  VIDEO_FIELDS,
} from "./content-management.shared.js";

async function listBanners(query) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 12);
  const { items, total } = await repo.findBanners({
    search: query.search,
    status: query.status,
    pageKey: query.pageKey,
    skip: (page - 1) * limit,
    take: limit,
  });
  return { items, pagination: pagination(page, limit, total) };
}

async function getBanner(id) {
  const banner = await repo.findBannerById(id);
  if (!banner) throw { status: 404, code: "BANNER_NOT_FOUND", message: "Banner not found" };
  return banner;
}

async function applyBannerFiles(data, files = {}) {
  if (files.desktopImage?.[0]) {
    data.desktopImageUrl = await uploadImage(files.desktopImage[0].buffer, "roborock/client-banners");
  }
  if (files.mobileImage?.[0]) {
    data.mobileImageUrl = await uploadImage(files.mobileImage[0].buffer, "roborock/client-banners");
  }
  return data;
}

async function createBanner(input, files, actor) {
  const data = await applyBannerFiles(pick(input, BANNER_FIELDS), files);
  const banner = await repo.createBanner(data);
  await recordContentAudit(actor, "banner.create", `Created banner ${banner.title || banner.id}`, null, banner);
  publishContentEvent("content.banner.updated", { bannerId: banner.id, pageKey: banner.pageKey, action: "create" }, actor);
  return banner;
}

async function updateBanner(id, input, files, actor) {
  const currentBanner = await getBanner(id);
  const data = await applyBannerFiles(pick(input, BANNER_FIELDS), files);
  const banner = await repo.updateBanner(id, data);
  await recordContentAudit(actor, "banner.update", `Updated banner ${banner.title || banner.id}`, currentBanner, banner);
  publishContentEvent("content.banner.updated", { bannerId: banner.id, pageKey: banner.pageKey, action: "update" }, actor);
  return banner;
}

async function deleteBanner(id, actor) {
  const currentBanner = await getBanner(id);
  const banner = await repo.softDeleteBanner(id);
  await recordContentAudit(actor, "banner.delete", `Deleted banner ${currentBanner.title || currentBanner.id}`, currentBanner, banner);
  publishContentEvent("content.banner.updated", { bannerId: banner.id, pageKey: banner.pageKey, action: "delete" }, actor);
  return banner;
}

async function listVideos(query) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 12);
  const { items, total } = await repo.findVideos({
    search: query.search,
    status: query.status,
    pageKey: query.pageKey,
    sectionKey: query.sectionKey,
    skip: (page - 1) * limit,
    take: limit,
  });
  return { items, pagination: pagination(page, limit, total) };
}

async function getVideo(id) {
  const video = await repo.findVideoById(id);
  if (!video) throw { status: 404, code: "VIDEO_NOT_FOUND", message: "Video not found" };
  return video;
}

async function applyVideoFiles(data, files = {}) {
  if (files.video?.[0]) {
    data.videoUrl = await uploadVideo(files.video[0].buffer, "roborock/client-videos");
  }
  if (files.poster?.[0]) {
    data.posterUrl = await uploadImage(files.poster[0].buffer, "roborock/client-videos/posters");
  }
  return data;
}

async function createVideo(input, files, actor) {
  const data = await applyVideoFiles(pick(input, VIDEO_FIELDS), files);
  if (!data.videoUrl) {
    throw { status: 400, code: "VIDEO_REQUIRED", message: "Video file or external videoUrl is required" };
  }
  const video = await repo.createVideo(data);
  await recordContentAudit(actor, "video.create", `Created video ${video.title || video.id}`, null, video);
  publishContentEvent("content.video.updated", { videoId: video.id, pageKey: video.pageKey, sectionKey: video.sectionKey, action: "create" }, actor);
  return video;
}

async function updateVideo(id, input, files, actor) {
  const currentVideo = await getVideo(id);
  const data = await applyVideoFiles(pick(input, VIDEO_FIELDS), files);
  const video = await repo.updateVideo(id, data);
  await recordContentAudit(actor, "video.update", `Updated video ${video.title || video.id}`, currentVideo, video);
  publishContentEvent("content.video.updated", { videoId: video.id, pageKey: video.pageKey, sectionKey: video.sectionKey, action: "update" }, actor);
  return video;
}

async function deleteVideo(id, actor) {
  const currentVideo = await getVideo(id);
  const video = await repo.softDeleteVideo(id);
  await recordContentAudit(actor, "video.delete", `Deleted video ${currentVideo.title || currentVideo.id}`, currentVideo, video);
  publishContentEvent("content.video.updated", { videoId: video.id, pageKey: video.pageKey, sectionKey: video.sectionKey, action: "delete" }, actor);
  return video;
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

