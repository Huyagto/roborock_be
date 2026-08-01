import http from "node:http";
import app from "@/app.js";
import env from "@/config/env.js";
import prisma from "@/config/prisma.js";
import { listCategories, listProducts } from "@/modules/catalog/service/catalog-storefront.service.js";
import { listPageSections } from "@/modules/content/service/content-storefront.service.js";
import { startPaymentReconciliationScheduler } from "@/modules/payment/service/payment-reconciliation.scheduler.js";
import { initializeRealtimeBus } from "@/shared/realtime/event-bus.js";
import { initializeRedisStore } from "@/shared/redis/redis-store.js";

const port = Number(env.PORT || 5000);

const server = http.createServer(app);

// Keep connections reusable through common reverse proxies/load balancers so
// bursts of API calls do not repeatedly pay the TCP/TLS setup cost.
server.keepAliveTimeout = 65_000;
server.headersTimeout = 66_000;
server.requestTimeout = 30_000;

// Establish the database pool before advertising readiness. Otherwise the
// first real visitor pays the connection setup cost after every deployment.
await prisma.$connect();

// Redis is an optional cross-instance transport. Initialization runs in the
// background so an unavailable Redis service never blocks API startup; local
// SSE delivery remains active as the fallback.
void initializeRealtimeBus({ url: env.REDIS_URL, channel: env.REDIS_REALTIME_CHANNEL });
void initializeRedisStore({ url: env.REDIS_URL });

const storefrontWarmup = await Promise.allSettled([
  listProducts({ page: 1, limit: 12, view: "catalog", sortBy: "sortOrder", sortOrder: "desc" }),
  listProducts({ page: 1, limit: 1, view: "catalog", sortBy: "sortOrder", sortOrder: "desc" }),
  listCategories({ page: 1, limit: 50 }),
  listPageSections({ pageKey: "home" }),
]);
const failedWarmups = storefrontWarmup.filter((result) => result.status === "rejected").length;
if (failedWarmups) {
  console.warn(`Storefront cache warmup skipped ${failedWarmups} source(s)`);
}

server.listen(port, "0.0.0.0", () => {
  console.log(`Server is running on port ${port}`);
  console.log("address:", server.address());
});

server.on("error", (err) => {
  console.error("Server error:", err);
});

startPaymentReconciliationScheduler();
