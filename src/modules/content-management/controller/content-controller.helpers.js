import success from "@/shared/responses/success.js";

const ok = (res, message, data) => success(res, 200, message, data);
const created = (res, message, data) => success(res, 201, message, data);

function actorFrom(req) {
  return { userId: req.user?.id, roleCode: req.user?.role, ipAddress: req.ip };
}

export {
  actorFrom,
  created,
  ok,
};
