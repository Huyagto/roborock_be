const HTTP_METHODS = new Set(["delete", "get", "patch", "post", "put"]);

function defineOperation(definition = {}) {
  const operationId = String(definition.operationId || "").trim();
  const method = String(definition.method || "").trim().toLowerCase();
  const path = String(definition.path || "").trim();
  const owner = String(definition.owner || "").trim();
  const audience = String(definition.audience || "").trim();
  const auth = String(definition.auth || "").trim();

  if (!operationId) {
    throw new TypeError("Operation contract requires a stable operationId");
  }
  if (!HTTP_METHODS.has(method)) {
    throw new TypeError(`Unsupported operation method: ${definition.method}`);
  }
  if (!path.startsWith("/")) {
    throw new TypeError(`Operation path must start with '/': ${path}`);
  }
  if (!owner || !audience || !auth) {
    throw new TypeError(
      `Operation ${operationId} requires owner, audience, and auth metadata`,
    );
  }

  const request = definition.request
    ? Object.freeze({ ...definition.request })
    : undefined;
  const response = definition.response
    ? Object.freeze({ ...definition.response })
    : undefined;

  return Object.freeze({
    ...definition,
    operationId,
    method,
    path,
    owner,
    audience,
    auth,
    ...(request ? { request } : {}),
    ...(response ? { response } : {}),
  });
}

export { defineOperation };
