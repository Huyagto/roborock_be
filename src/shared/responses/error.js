function error(res, statusCode = 500, message = "Internal server error", details = null, code = "INTERNAL_ERROR") {
  const body = {
    success: false,
    error: {
      code,
      message,
    },
  };

  if (details) {
    body.error.details = details;
  }

  return res.status(statusCode).json(body);
}

export { error };
export default error;
