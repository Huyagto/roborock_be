import { normalizeWorkbenchResponseData } from "@/modules/workbench/controller/workbench.response-normalizer.js";
import success from "@/shared/responses/success.js";

const ok = (res, message, data) =>
  success(res, 200, message, normalizeWorkbenchResponseData(data));
const created = (res, message, data) =>
  success(res, 201, message, normalizeWorkbenchResponseData(data));

export { created, ok };
