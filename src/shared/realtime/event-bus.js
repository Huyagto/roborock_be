const clients = new Map();

function getConnectionCount() {
  let total = 0;
  for (const userClients of clients.values()) total += userClients.size;
  return total;
}

function assertRealtimeCapacity(user, { perUser = 3, total = 1000 } = {}) {
  const userCount = clients.get(Number(user.id))?.size || 0;
  if (userCount >= perUser || getConnectionCount() >= total) {
    throw { status: 429, code: "SSE_CONNECTION_LIMIT", message: "Too many realtime connections" };
  }
}

function eventPayload(type, data = {}, actor = null, scope = {}) {
  return {
    eventId: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    type,
    occurredAt: new Date().toISOString(),
    actor,
    scope,
    data,
  };
}

function writeEvent(res, event) {
  if (res.destroyed || res.writableEnded) return false;
  res.write(`event: ${event.type}\n`);
  res.write(`data: ${JSON.stringify(event)}\n\n`);
  return true;
}

function registerRealtimeClient(user, res) {
  const userId = Number(user.id);
  const client = { userId, role: user.role, res };
  const userClients = clients.get(userId) || new Set();
  userClients.add(client);
  clients.set(userId, userClients);

  writeEvent(res, eventPayload("connection.ready", { userId }, { userId, roleCode: user.role }));

  return () => {
    userClients.delete(client);
    if (!userClients.size) {
      clients.delete(userId);
    }
  };
}

function publishToUser(userId, type, data = {}, actor = null, scope = {}) {
  const event = eventPayload(type, data, actor, scope);
  const userClients = clients.get(Number(userId));
  if (!userClients) return event;

  for (const client of userClients) {
    writeEvent(client.res, event);
  }

  return event;
}

function publishToRole(role, type, data = {}, actor = null, scope = {}) {
  const event = eventPayload(type, data, actor, { ...scope, roleCodes: [role] });

  for (const userClients of clients.values()) {
    for (const client of userClients) {
      if (client.role === role) {
        writeEvent(client.res, event);
      }
    }
  }

  return event;
}

function publishToAll(type, data = {}, actor = null, scope = {}) {
  const event = eventPayload(type, data, actor, scope);
  for (const userClients of clients.values()) {
    for (const client of userClients) writeEvent(client.res, event);
  }
  return event;
}

export { assertRealtimeCapacity, eventPayload, getConnectionCount, publishToAll, publishToRole, publishToUser, registerRealtimeClient };
