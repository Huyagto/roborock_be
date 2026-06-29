import * as service from "@/modules/Auth/service/auth.service.js";
import MESSAGES from "@/shared/constants/messages.js";
import success from "@/shared/responses/success.js";
import { registerRealtimeClient } from "@/shared/realtime/event-bus.js";

function requestMeta(req) {
  return {
    userAgent: req.get("user-agent"),
    ipAddress: req.ip,
  };
}

async function register(req, res, next) {
  try {
    const user = await service.register(req.validated);
    return success(res, 201, MESSAGES.AUTH.REGISTER_SUCCESS, user);
  } catch (err) {
    next(err);
  }
}

async function loginCustomer(req, res, next) {
  try {
    const result = await service.loginAs("customer", req.validated, requestMeta(req));
    return success(res, 200, MESSAGES.AUTH.LOGIN_SUCCESS, result);
  } catch (err) {
    next(err);
  }
}

async function loginStaff(req, res, next) {
  try {
    const result = await service.loginAs("staff", req.validated, requestMeta(req));
    return success(res, 200, MESSAGES.AUTH.LOGIN_SUCCESS, result);
  } catch (err) {
    next(err);
  }
}

async function loginAdmin(req, res, next) {
  try {
    const result = await service.loginAs("admin", req.validated, requestMeta(req));
    return success(res, 200, MESSAGES.AUTH.LOGIN_SUCCESS, result);
  } catch (err) {
    next(err);
  }
}

async function refresh(req, res, next) {
  try {
    const result = await service.refreshAuthTokens(req.validated.refreshToken, requestMeta(req));
    return success(res, 200, MESSAGES.AUTH.REFRESH_SUCCESS, result);
  } catch (err) {
    next(err);
  }
}

async function logout(req, res, next) {
  try {
    await service.logout(req.validated.refreshToken);
    return success(res, 200, MESSAGES.AUTH.LOGOUT_SUCCESS);
  } catch (err) {
    next(err);
  }
}

async function logoutAll(req, res, next) {
  try {
    await service.logoutAll(req.user.id);
    return success(res, 200, MESSAGES.AUTH.LOGOUT_ALL_SUCCESS);
  } catch (err) {
    next(err);
  }
}

async function me(req, res, next) {
  try {
    const user = await service.getCurrentUser(req.user.id);
    return success(res, 200, MESSAGES.AUTH.ME_SUCCESS, user);
  } catch (err) {
    next(err);
  }
}

async function permissions(req, res, next) {
  try {
    const user = await service.getCurrentUser(req.user.id);
    return success(res, 200, "Permissions retrieved successfully", {
      permissions: user.permissions,
      role: user.role,
    });
  } catch (err) {
    next(err);
  }
}

async function events(req, res) {
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
  });
  res.flushHeaders?.();

  const unregister = registerRealtimeClient(req.user, res);
  const heartbeat = setInterval(() => {
    res.write(": heartbeat\n\n");
  }, 25000);

  req.on("close", () => {
    clearInterval(heartbeat);
    unregister();
  });
}

async function changePassword(req, res, next) {
  try {
    await service.changePassword(req.user.id, req.validated);
    return success(res, 200, MESSAGES.AUTH.CHANGE_PASSWORD_SUCCESS);
  } catch (err) {
    next(err);
  }
}

export {
  register,
  loginCustomer,
  loginStaff,
  loginAdmin,
  refresh,
  logout,
  logoutAll,
  me,
  permissions,
  events,
  changePassword,
};
