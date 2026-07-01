import * as repo from "@/modules/profiles/repository/profiles.repository.js";

async function getProfiles(userId) {
  return repo.findAllByUser(userId);
}

async function getProfileById(id, userId) {
  const profile = await repo.findById(id);

  if (!profile) {
    throw { status: 404, message: "Profile not found" };
  }

  if (profile.userId !== Number(userId)) {
    throw { status: 403, message: "Forbidden" };
  }

  return profile;
}

async function createProfile(userId, data) {
  const count = await repo.countByUser(userId);
  const isDefault = count === 0 ? true : data.isDefault ?? false;

  if (isDefault) {
    await repo.clearDefault(userId);
  }

  return repo.create({
    ...data,
    userId: Number(userId),
    isDefault,
  });
}

async function updateProfile(id, userId, data) {
  await getProfileById(id, userId);

  if (data.isDefault) {
    await repo.clearDefault(userId);
  }

  return repo.update(id, data);
}

async function deleteProfile(id, userId) {
  await getProfileById(id, userId);

  const count = await repo.countByUser(userId);
  if (count <= 1) {
    throw { status: 400, message: "Không thể xóa profile duy nhất" };
  }

  const profile = await repo.findById(id);
  await repo.remove(id);

  if (profile.isDefault) {
    const remaining = await repo.findAllByUser(userId);
    if (remaining.length > 0) {
      await repo.update(remaining[0].id, { isDefault: true });
    }
  }

  return { message: "Profile deleted successfully" };
}

async function setDefaultProfile(id, userId) {
  await getProfileById(id, userId);
  await repo.clearDefault(userId);

  return repo.update(id, { isDefault: true });
}

export {
  getProfiles,
  getProfileById,
  createProfile,
  updateProfile,
  deleteProfile,
  setDefaultProfile,
};