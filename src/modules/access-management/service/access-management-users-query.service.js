import * as repo from "@/modules/access-management/repository/access-management.repository.js";

import { userDto } from "./access-management.helpers.js";
import { remember } from "@/shared/cache/memory-cache.js";

function queryCacheKey(query) {
  const normalized = Object.fromEntries(
    Object.entries(query).filter(([, value]) => value !== undefined && value !== "").sort(([a], [b]) => a.localeCompare(b)),
  );
  return `access:users:${JSON.stringify(normalized)}`;
}

async function listUsersByQuery(query = {}) {
  const users = await remember(queryCacheKey(query), () => repo.listUsers(query), 15_000, 30_000);
  return users.map(userDto);
}

export { listUsersByQuery };

