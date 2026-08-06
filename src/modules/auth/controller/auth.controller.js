import * as service from "@/modules/auth/service/auth.service.js";
import MESSAGES from "@/shared/constants/messages.js";
import success from "@/shared/responses/success.js";
import { assertRealtimeCapacity, registerRealtimeClient } from "@/shared/realtime/event-bus.js";
import env from "@/config/env.js";

function requestMeta(req) {
  return {
    userAgent: req.get("user-agent"),
    ipAddress: req.ip,
  };
}

function parseCookies(req) {
  const header = req.headers.cookie;
  if (!header) return {};

  return header.split(";").reduce((cookies, chunk) => {
    const [key, ...rest] = chunk.trim().split("=");
    if (!key) return cookies;
    cookies[key] = decodeURIComponent(rest.join("=") || "");
    return cookies;
  }, {});
}

function readRefreshToken(req) {
  return req.validated?.refreshToken
    || parseCookies(req)[env.AUTH_REFRESH_COOKIE_NAME]
    || null;
}

function refreshCookieOptions() {
  const maxAge = parseDurationToMs(env.JWT_REFRESH_EXPIRES);
  return {
    httpOnly: true,
    secure: env.AUTH_COOKIE_SECURE,
    sameSite: env.AUTH_COOKIE_SAME_SITE,
    path: "/api/auth",
    ...(maxAge ? { maxAge } : {}),
  };
}

function parseDurationToMs(value) {
  const normalized = String(value || "").trim().toLowerCase();
  const match = normalized.match(/^(\d+)(ms|s|m|h|d)$/);
  if (!match) return null;

  const amount = Number(match[1]);
  const unit = match[2];
  const multipliers = {
    ms: 1,
    s: 1000,
    m: 60 * 1000,
    h: 60 * 60 * 1000,
    d: 24 * 60 * 60 * 1000,
  };

  return amount * multipliers[unit];
}

function setRefreshCookie(res, refreshToken) {
  return res.cookie(env.AUTH_REFRESH_COOKIE_NAME, refreshToken, {
    ...refreshCookieOptions(),
  });
}

function publicSession(result) {
  const { refreshToken: _refreshToken, ...session } = result;
  return session;
}

function clearRefreshCookie(res) {
  return res.clearCookie(env.AUTH_REFRESH_COOKIE_NAME, refreshCookieOptions());
}

async function register(req, res, next) {
  try {
    const user = await service.register(req.validated);
    return success(res, 201, MESSAGES.AUTH.REGISTER_SUCCESS, user);
  } catch (err) {
    next(err);
  }
}

async function requestRegistrationOtp(req, res, next) {
  try {
    const result = await service.requestRegistrationOtp(req.validated);
    return success(res, 200, "Mã OTP đăng ký đã được gửi.", result);
  } catch (err) {
    next(err);
  }
}

async function loginCustomer(req, res, next) {
  try {
    const result = await service.loginAs("customer", req.validated, requestMeta(req));
    setRefreshCookie(res, result.refreshToken);
    return success(res, 200, MESSAGES.AUTH.LOGIN_SUCCESS, publicSession(result));
  } catch (err) {
    next(err);
  }
}

async function loginStaff(req, res, next) {
  try {
    const result = await service.loginAs("staff", req.validated, requestMeta(req));
    setRefreshCookie(res, result.refreshToken);
    return success(res, 200, MESSAGES.AUTH.LOGIN_SUCCESS, publicSession(result));
  } catch (err) {
    next(err);
  }
}

async function loginAdmin(req, res, next) {
  try {
    const result = await service.loginAs("admin", req.validated, requestMeta(req));
    setRefreshCookie(res, result.refreshToken);
    return success(res, 200, MESSAGES.AUTH.LOGIN_SUCCESS, publicSession(result));
  } catch (err) {
    next(err);
  }
}

async function login(req, res, next) {
  try {
    const result = await service.login(req.validated, requestMeta(req));
    setRefreshCookie(res, result.refreshToken);
    return success(res, 200, MESSAGES.AUTH.LOGIN_SUCCESS, publicSession(result));
  } catch (err) {
    next(err);
  }
}

async function refresh(req, res, next) {
  try {
    const refreshToken = readRefreshToken(req);
    const result = await service.refreshAuthTokens(refreshToken, requestMeta(req));
    setRefreshCookie(res, result.refreshToken);
    return success(res, 200, MESSAGES.AUTH.REFRESH_SUCCESS, publicSession(result));
  } catch (err) {
    next(err);
  }
}

async function logout(req, res, next) {
  try {
    const refreshToken = readRefreshToken(req);
    if (refreshToken) {
      await service.logout(refreshToken);
    }
    clearRefreshCookie(res);
    return success(res, 200, MESSAGES.AUTH.LOGOUT_SUCCESS);
  } catch (err) {
    next(err);
  }
}

async function logoutAll(req, res, next) {
  try {
    await service.logoutAll(req.user.id);
    clearRefreshCookie(res);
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

async function events(req, res, next) {
  try {
    assertRealtimeCapacity(req.user, {
      perUser: env.SSE_MAX_CONNECTIONS_PER_USER,
      total: env.SSE_MAX_CONNECTIONS_TOTAL,
    });
  } catch (error) {
    return next(error);
  }
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders?.();
  res.write("retry: 5000\n\n");

  const unregister = registerRealtimeClient(req.user, res);
  const heartbeat = setInterval(() => {
    res.write(": heartbeat\n\n");
  }, 25000);

  let cleaned = false;
  let maxLifetime;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    clearInterval(heartbeat);
    clearTimeout(maxLifetime);
    unregister();
  };
  maxLifetime = setTimeout(() => {
    cleanup();
    if (!res.writableEnded) res.end();
  }, env.SSE_MAX_CONNECTION_MS);

  req.once("aborted", cleanup);
  res.once("close", cleanup);
  res.once("error", cleanup);
  return undefined;
}

async function changePassword(req, res, next) {
  try {
    await service.changePassword(req.user.id, req.validated);
    return success(res, 200, MESSAGES.AUTH.CHANGE_PASSWORD_SUCCESS);
  } catch (err) {
    next(err);
  }
}

async function requestChangePasswordOtp(req, res, next) {
  try {
    const result = await service.requestChangePasswordOtp(req.user.id);
    return success(res, 200, "Mã OTP đổi mật khẩu đã được gửi.", result);
  } catch (err) {
    next(err);
  }
}
async function requestAccountPhoneOtp(req, res, next) {
  try {
    const result = await service.requestAccountPhoneOtp(req.user.id, req.validated);
    return success(res, 200, "Mã OTP xác thực số điện thoại đã được gửi.", result);
  } catch (err) { next(err); }
}

async function confirmAccountPhone(req, res, next) {
  try {
    const result = await service.confirmAccountPhone(req.user.id, req.validated);
    return success(res, 200, "Số điện thoại tài khoản đã được cập nhật.", result);
  } catch (err) { next(err); }
}
async function googleLogin(req, res, next) {
  try {
   
    const result = await service.loginWithGoogle(req.validated, requestMeta(req));
    setRefreshCookie(res, result.refreshToken);
    return success(res, 200, MESSAGES.AUTH.LOGIN_SUCCESS, publicSession(result));
  } catch (err) {
    next(err);
  }
}

async function forgotPassword(req, res, next) {
  try {
    await service.forgotPassword(req.validated);
    return success(res, 200, "Nếu email tồn tại, mã xác nhận đã được gửi.");
  } catch (err) {
    next(err);
  }
}

async function resetPassword(req, res, next) {
  try {
    await service.resetPassword(req.validated);
    return success(res, 200, "Đặt lại mật khẩu thành công.");
  } catch (err) {
    next(err);
  }
}

export {
  register,
  requestRegistrationOtp,
  login,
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
  requestChangePasswordOtp,
  requestAccountPhoneOtp,
  confirmAccountPhone,
  googleLogin,
  forgotPassword,
  resetPassword,
};
