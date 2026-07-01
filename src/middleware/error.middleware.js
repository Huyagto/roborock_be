import { ZodError } from "zod";
import errorResponse from "@/shared/responses/error.js";
import { appendErrorLog } from "@/shared/system/error-log.service.js";

function errorMiddleware(err, req, res, next) {
  console.error("BACKEND ERROR:", err);
  console.error("PATH:", req.method, req.originalUrl);

  void appendErrorLog({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    level: "error",
    method: req.method,
    path: req.originalUrl,
    message: err?.message || "Internal server error",
    code: err?.code || null,
    status: Number(err?.status || err?.statusCode || 500),
    stack: err?.stack || null,
    createdAt: new Date().toISOString(),
  });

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
