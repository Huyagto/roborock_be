import success from "@/shared/responses/success.js";
import * as service from "../service/supplier-returns.service.js";
const wrap = (message, handler, code = 200) => async (req, res, next) => { try { return success(res, code, message, await handler(req)); } catch (error) { return next(error); } };
export const list = wrap("Supplier returns retrieved", (req) => service.list(req.user.id, req.validated));
export const candidates = wrap("Supplier return candidates retrieved", (req) => service.candidates(req.user.id));
export const get = wrap("Supplier return retrieved", (req) => service.get(req.user.id, req.params.id));
export const create = wrap("Supplier return created", (req) => service.create(req.user.id, req.validated), 201);
export const action = wrap("Supplier return updated", (req) => service.action(req.user.id, req.params.id, req.params.action, req.validated));
export const addEvidence = wrap("Supplier return evidence added", (req) => service.addEvidence(req.user.id, req.params.id, req.validated), 201);
