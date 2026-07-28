import * as repository from "@/modules/customer-care/repository/customer-care.repository.js";

async function getScope(userId) {
  const user = await repository.findUserScope(userId);
  if (!user) {
    throw {
      status: 404,
      message: "User not found",
      code: "RESOURCE_NOT_FOUND",
    };
  }
  return {
    user,
    branchIds: repository.deriveBranchIds(user),
  };
}

function getRoleName(scope) {
  return scope.user?.role?.name;
}

export { getRoleName, getScope };
