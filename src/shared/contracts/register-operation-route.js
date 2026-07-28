function registerOperationRoute(router, operation, ...handlers) {
  const register = router?.[operation?.method];

  if (typeof register !== "function") {
    throw new TypeError(
      `Router does not support operation method: ${operation?.method}`,
    );
  }

  return register.call(router, operation.path, ...handlers);
}

export { registerOperationRoute };
