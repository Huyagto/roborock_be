import assert from "node:assert/strict";
import test from "node:test";
import {
  customerCareTicketCreateBodySchema as customerTicketCreateSchema,
} from "../src/modules/customer-care/validation/customer-care-operations.validation.js";
import {
  transferCreateBodySchema as transferCreateSchema,
  transferStatusBodySchema as transferStatusUpdateSchema,
} from "../src/modules/transfers/validation/transfers-operations.validation.js";

test("transfer schemas coerce identifiers and reject invalid quantities or rejection notes", () => {
  const transfer = transferCreateSchema.parse({
    fromWarehouseId: "2",
    toWarehouseId: "5",
    items: [{ productId: "8", quantity: "3" }],
  });

  assert.deepEqual(transfer, {
    fromWarehouseId: 2,
    toWarehouseId: 5,
    items: [{ productId: 8, quantity: 3 }],
  });
  assert.throws(
    () => transferCreateSchema.parse({
      fromWarehouseId: 2,
      toWarehouseId: 5,
      items: [{ productId: 8, quantity: 0 }],
    }),
  );
  assert.throws(
    () => transferStatusUpdateSchema.parse({ status: "REJECTED", note: "No" }),
  );
});

test("POS customer ticket validation requires the selected order context", () => {
  const validTicket = customerTicketCreateSchema.parse({
    customerId: "44",
    posOrderId: "91",
    orderItemId: "14",
    productId: "3",
    type: "RETURN",
    reason: "Defective on arrival",
  });

  assert.equal(validTicket.customerId, 44);
  assert.equal(validTicket.type, "RETURN");
  assert.throws(
    () => customerTicketCreateSchema.parse({
      posOrderId: 91,
      type: "RETURN",
      reason: "Defective on arrival",
    }),
  );
});
