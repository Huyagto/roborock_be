function defineWorkflow(definition) {
  const actions = Object.freeze(
    Object.fromEntries(
      Object.entries(definition).map(([name, config]) => [
        name,
        Object.freeze({
          to: config.to,
          from: Object.freeze([...config.from]),
          roles: Object.freeze([...config.roles]),
        }),
      ]),
    ),
  );

  function resolve(action, currentStatus, role) {
    const transition = actions[action];
    if (!transition) {
      throw { status: 400, code: "UNKNOWN_WORKFLOW_ACTION", message: `Unknown workflow action: ${action}` };
    }
    if (!transition.from.includes(currentStatus)) {
      throw { status: 409, code: "INVALID_WORKFLOW_TRANSITION", message: `Cannot run ${action} from ${currentStatus}` };
    }
    if (!transition.roles.includes(role)) {
      throw { status: 403, code: "WORKFLOW_ROLE_FORBIDDEN", message: `${role} cannot run ${action}` };
    }
    return transition.to;
  }

  return Object.freeze({ actions, resolve });
}

export { defineWorkflow };
