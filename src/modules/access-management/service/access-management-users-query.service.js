import * as repo from "@/modules/access-management/repository/access-management.repository.js";

import { userDto } from "./access-management.helpers.js";

async function listUsersByQuery(query = {}) {
  const users = await repo.listUsers(query);
  return users.map(userDto);
}

export { listUsersByQuery };

