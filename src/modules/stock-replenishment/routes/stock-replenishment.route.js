import { Router } from "express";
import {
  authMiddleware,
  requireAnyPermission,
  validate,
} from "@/middleware/index.js";
import * as c from "../controller/stock-replenishment.controller.js";
import * as v from "../validation/stock-replenishment.validation.js";
const r = Router();
r.use(authMiddleware);
r.get(
  "/shortages",
  requireAnyPermission("stock_shortage.read"),
  validate(v.listShortageSchema, "query"),
  c.list,
);
r.post(
  "/shortages",
  requireAnyPermission("stock_shortage.create"),
  validate(v.createShortageSchema),
  c.create,
);
r.get("/shortages/:id", requireAnyPermission("stock_shortage.read"), c.get);
r.get(
  "/shortages/:id/source-options",
  requireAnyPermission("stock_shortage.ops_review"),
  c.sources,
);
r.post(
  "/shortages/:id/actions/:action",
  requireAnyPermission(
    "stock_shortage.create",
    "stock_shortage.store_approve",
    "stock_shortage.ops_review",
  ),
  validate(v.actionSchema),
  c.action,
);
export default r;
