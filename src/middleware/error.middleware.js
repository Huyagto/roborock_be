import { ZodError } from "zod";
import env from "@/config/env.js";
import errorResponse from "@/shared/responses/error.js";
import { appendErrorLog } from "@/shared/system/error-log.service.js";

function errorMiddleware(err, req, res, next) {
  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    level: "error",
    method: req.method,
    path: req.path,
    message: err?.message || "Internal server error",
    code: err?.code || null,
    status: Number(err?.status || err?.statusCode || 500),
    stack: err?.stack || null,
    createdAt: new Date().toISOString(),
  };
  if (env.ERROR_LOG_STDOUT) console.error(JSON.stringify({ type: "backend.error", ...entry }));
  void appendErrorLog(entry);

  if (res.headersSent) {
    return next(err);
  }

  if (err instanceof ZodError) {
    return errorResponse(res, 400, "Validation error", err.issues, "VALIDATION_ERROR");
  }

  const statusCode = Number(err?.status || err?.statusCode || 500);
  const message = err?.message || "Internal server error";
  const code = err?.code || (statusCode >= 500 ? "INTERNAL_ERROR" : "REQUEST_ERROR");

  return errorResponse(res, statusCode, message, err?.details || null, code);
}

export default errorMiddleware;
