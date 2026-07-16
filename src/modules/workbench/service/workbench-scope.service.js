import * as repo from "@/modules/workbench/repository/workbench.repository.js";

async function getScope(userId) {
  const user = await repo.findUserScope(userId);
  if (!user) throw { status: 404, message: "User not found", code: "RESOURCE_NOT_FOUND" };
  return { user, branchIds: repo.deriveBranchIds(user) };
}

function getRoleName(scope) {
  return scope.user?.role?.name;
}

export { getRoleName, getScope };
