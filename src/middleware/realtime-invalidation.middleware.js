import { publishToAll } from "@/shared/realtime/event-bus.js";

const MUTATION_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function eventTypeFor(path) {
  if (/^\/api\/(purchase-orders|after-sales|supplier-returns|stock-replenishment)(\/|$)/.test(path)) return "workflow.changed";
  if (/^\/api\/workbench(\/|$)/.test(path)) return "workbench.changed";
  if (/^\/api\/client\/(orders|notifications)(\/|$)/.test(path)) return "customer.changed";
  if (/^\/api\/payment(\/|$)/.test(path)) return "payment.changed";
  return null;
}

function realtimeInvalidationMiddleware(req, res, next) {
  if (!MUTATION_METHODS.has(req.method)) return next();
  const type = eventTypeFor(req.originalUrl.split("?")[0]);
  if (!type) return next();

  res.once("finish", () => {
    if (res.statusCode >= 400) return;
    publishToAll(type, {
      method: req.method,
      path: req.originalUrl.split("?")[0],
    }, req.user ? { userId: req.user.id, roleCode: req.user.role } : null);
  });
  return next();
}

export default realtimeInvalidationMiddleware;
