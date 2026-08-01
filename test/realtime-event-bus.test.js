import assert from "node:assert/strict";
import test from "node:test";
import {
  getConnectionCount,
  publishToAll,
  publishToRole,
  publishToUser,
  registerRealtimeClient,
} from "@/shared/realtime/event-bus.js";

function responseRecorder() {
  const writes = [];
  return {
    destroyed: false,
    writableEnded: false,
    write(chunk) { writes.push(chunk); },
    writes,
  };
}

function deliveredTypes(response) {
  return response.writes
    .filter((chunk) => chunk.startsWith("event:"))
    .map((chunk) => chunk.slice(6).trim());
}

test("local realtime fallback preserves user, role, and global targeting", () => {
  const bodResponse = responseRecorder();
  const warehouseResponse = responseRecorder();
  const unregisterBod = registerRealtimeClient({ id: 101, role: "BOD" }, bodResponse);
  const unregisterWarehouse = registerRealtimeClient({ id: 202, role: "WAREHOUSE_STAFF" }, warehouseResponse);

  bodResponse.writes.length = 0;
  warehouseResponse.writes.length = 0;

  publishToUser(101, "user.changed");
  assert.deepEqual(deliveredTypes(bodResponse), ["user.changed"]);
  assert.deepEqual(deliveredTypes(warehouseResponse), []);

  publishToRole("WAREHOUSE_STAFF", "warehouse.changed");
  assert.deepEqual(deliveredTypes(bodResponse), ["user.changed"]);
  assert.deepEqual(deliveredTypes(warehouseResponse), ["warehouse.changed"]);

  publishToAll("workbench.changed");
  assert.deepEqual(deliveredTypes(bodResponse), ["user.changed", "workbench.changed"]);
  assert.deepEqual(deliveredTypes(warehouseResponse), ["warehouse.changed", "workbench.changed"]);
  assert.equal(getConnectionCount(), 2);

  unregisterBod();
  unregisterWarehouse();
  assert.equal(getConnectionCount(), 0);
});
