import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

import {
  completeExternalRepairJob,
  createExternalRepairJob,
  requestExternalRepairQuote,
} from "../src/shared/services/external-repair-provider.service.js";
import {
  recordProductSerialHistory,
} from "../src/modules/after-sales/service/product-serial-history.service.js";

const schema = readFileSync(new URL("../prisma/schema.prisma", import.meta.url), "utf8");
const migration = readFileSync(new URL("../prisma/migrations/20260801090000_normalize_phone_serial_service_history/migration.sql", import.meta.url), "utf8");

test("schema keeps OTP phone on User and removes the unused Article model", () => {
  assert.match(schema, /model User \{[\s\S]*?phone\s+String\?\s+@unique/);
  assert.doesNotMatch(schema, /model Article \{/);
  assert.equal(existsSync(new URL("../prisma/schema.chapter3.prisma", import.meta.url)), false);
});

test("migration enforces one default profile per user", () => {
  assert.match(migration, /CREATE UNIQUE INDEX "uq_profiles_one_default_per_user"[\s\S]*WHERE "is_default" = TRUE/);
});

test("serial history records a repair event and links a legacy case", async () => {
  const updates = [];
  const creates = [];
  const tx = {
    productSerial: { findFirst: async () => ({ id: 9, serialNumber: "SERIAL-9", productId: 4 }) },
    afterSalesCase: { update: async (query) => updates.push(query) },
    productSerialServiceHistory: { create: async (query) => { creates.push(query); return query.data; } },
  };

  await recordProductSerialHistory(tx, {
    current: { id: 3, productId: 4, serialNumber: "SERIAL-9", status: "TECH_INSPECTING" },
    eventType: "STATUS_CHANGED",
    status: "WAITING_EXTERNAL_REPAIR",
    actorId: 7,
    description: "Đã gửi sửa ngoài",
  });

  assert.equal(updates[0].data.productSerialId, 9);
  assert.equal(creates[0].data.productSerialId, 9);
  assert.equal(creates[0].data.afterSalesCaseId, 3);
});

test("mock external repair provider supports quote, dispatch and completion", async () => {
  const quote = await requestExternalRepairQuote({ caseId: 3, productId: 4, serialNumber: "SERIAL-9", description: "Lỗi động cơ" });
  const job = await createExternalRepairJob({ caseId: 3, caseCode: "AS-3", serialNumber: "SERIAL-9", description: "Lỗi động cơ" });
  const completed = await completeExternalRepairJob({ jobId: job.jobId, result: "Đã thay động cơ", actualRepairCost: quote.estimatedCost });

  assert.equal(quote.providerCode, "ROBOCARE_MOCK");
  assert.equal(job.status, "ACCEPTED");
  assert.equal(completed.status, "COMPLETED");
  assert.equal(completed.jobId, job.jobId);
});
