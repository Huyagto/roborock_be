import * as service from "@/modules/profiles/service/profiles.service.js";
import MESSAGES from "@/shared/constants/messages.js";
import success from "@/shared/responses/success.js";

async function getAll(req, res, next) {
  try {
    const result = await service.getProfiles(req.user.id);
    return success(res, 200, MESSAGES.PROFILE.GET_ALL_SUCCESS, result);
  } catch (err) {
    next(err);
  }
}

async function getById(req, res, next) {
  try {
    const result = await service.getProfileById(req.params.id, req.user.id);
    return success(res, 200, MESSAGES.PROFILE.GET_SUCCESS, result);
  } catch (err) {
    next(err);
  }
}

async function create(req, res, next) {
  try {
    const result = await service.createProfile(req.user.id, req.validated);
    return success(res, 201, MESSAGES.PROFILE.CREATE_SUCCESS, result);
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const result = await service.updateProfile(req.params.id, req.user.id, req.validated);
    return success(res, 200, MESSAGES.PROFILE.UPDATE_SUCCESS, result);
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    const result = await service.deleteProfile(req.params.id, req.user.id);
    return success(res, 200, MESSAGES.PROFILE.DELETE_SUCCESS, result);
  } catch (err) {
    next(err);
  }
}

async function setDefault(req, res, next) {
  try {
    const result = await service.setDefaultProfile(req.params.id, req.user.id);
    return success(res, 200, MESSAGES.PROFILE.SET_DEFAULT_SUCCESS, result);
  } catch (err) {
    next(err);
  }
}

export { getAll, getById, create, update, remove, setDefault };