import success from "@/shared/responses/success.js";

function createSuccessHandler(message, handler, statusCode = 200, transform = (data) => data) {
  return async function successHandler(req, res, next) {
    try {
      const data = transform(await handler(req));
      return success(res, statusCode, message, data);
    } catch (error) {
      return next(error);
    }
  };
}

export default createSuccessHandler;
