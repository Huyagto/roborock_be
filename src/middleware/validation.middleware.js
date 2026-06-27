import { ZodError } from "zod";
import errorResponse from "@/shared/responses/error.js";

function validate(schema, source = 'body') {
  return (req, res, next) => {
    try {
      req.validated = schema.parse(req[source]);
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        return errorResponse(res, 400, "Validation error", err.issues, "VALIDATION_ERROR");
      }
      next(err);
    }
  };
}

export { validate };
export default validate;
