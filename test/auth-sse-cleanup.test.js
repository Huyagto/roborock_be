import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadModuleWithMocks } from "./helpers/load-module-with-mocks.js";

const directory = path.dirname(fileURLToPath(import.meta.url));
const controllerPath = path.join(directory, "../src/modules/auth/controller/auth.controller.js");

function request() {
  const req = new EventEmitter();
  req.user = { id: 7, role: "CUSTOMER" };
  return req;
}

function response() {
  const res = new EventEmitter();
  res.writableEnded = false;
  res.set = () => res;
  res.flushHeaders = () => undefined;
  res.write = () => true;
  res.end = () => { res.writableEnded = true; };
  return res;
}

test("SSE releases capacity on response close and permits an immediate reconnect", async () => {
  let active = 0;
  let unregisterCalls = 0;
  const controller = await loadModuleWithMocks(controllerPath, {
    "@/modules/auth/service/auth.service.js": {},
    "@/shared/constants/messages.js": { default: { AUTH: {} } },
    "@/shared/responses/success.js": { default: () => undefined },
    "@/shared/realtime/event-bus.js": {
      assertRealtimeCapacity: () => {
        if (active >= 1) throw { status: 429, code: "SSE_CONNECTION_LIMIT" };
      },
      registerRealtimeClient: () => {
        active += 1;
        return () => {
          unregisterCalls += 1;
          active -= 1;
        };
      },
    },
    "@/config/env.js": { default: { SSE_MAX_CONNECTIONS_PER_USER: 1, SSE_MAX_CONNECTIONS_TOTAL: 1, SSE_MAX_CONNECTION_MS: 60_000 } },
  }, { setInterval, clearInterval, setTimeout, clearTimeout });

  const firstReq = request();
  const firstRes = response();
  const errors = [];
  await controller.events(firstReq, firstRes, (error) => errors.push(error));
  assert.equal(active, 1);
  firstRes.emit("close");
  firstReq.emit("aborted");
  assert.equal(active, 0);
  assert.equal(unregisterCalls, 1, "cleanup must remain idempotent when close and aborted both fire");

  const secondRes = response();
  await controller.events(request(), secondRes, (error) => errors.push(error));
  assert.equal(active, 1, "closed response must release its connection slot");
  assert.deepEqual(errors, []);
  secondRes.emit("close");
});
