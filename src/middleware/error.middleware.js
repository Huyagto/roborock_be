import { ZodError } from "zod";
import errorResponse from "@/shared/responses/error.js";

function errorMiddleware(err, req, res, next) {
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
