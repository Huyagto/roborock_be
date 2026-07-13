import http from "node:http";
import app from "@/app.js";
import env from "@/config/env.js";
import { startPaymentReconciliationScheduler } from "@/modules/payment/service/payment-reconciliation.scheduler.js";

const port = Number(env.PORT || 5000);

const server = http.createServer(app);

server.listen(port, "0.0.0.0", () => {
  console.log(`Server is running on port ${port}`);
  console.log("address:", server.address());
});

server.on("error", (err) => {
  console.error("Server error:", err);
});

startPaymentReconciliationScheduler();
