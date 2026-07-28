import prisma from "@/config/prisma.js";
import { resolveNearestBranchForOrder } from "@/modules/locations/service/locations-branch-routing.service.js";

async function routeOrderToBranch({ items, shipping }) {
  return resolveNearestBranchForOrder({
    items,
    shipping,
    db: prisma,
  });
}

export { routeOrderToBranch };
