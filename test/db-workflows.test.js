import test from "node:test";
import assert from "node:assert/strict";
import prisma from "../src/config/prisma.js";

const dbTest = process.env.RUN_DB_TESTS === "1" ? test : test.skip;

dbTest("stocktaking optimistic version accepts only one writer", async () => {
  await assert.rejects(prisma.$transaction(async (tx) => {
    const warehouse = await tx.warehouse.findFirstOrThrow();
    const user = await tx.user.findFirstOrThrow({ where: { role: { name: "WAREHOUSE_STAFF" } } });
    const row = await tx.stocktaking.create({ data: { warehouseId: warehouse.id, createdBy: user.id } });
    const first = await tx.stocktaking.updateMany({ where: { id: row.id, version: 1 }, data: { status: "COUNTING", version: { increment: 1 } } });
    const stale = await tx.stocktaking.updateMany({ where: { id: row.id, version: 1 }, data: { status: "COUNTING", version: { increment: 1 } } });
    assert.equal(first.count, 1); assert.equal(stale.count, 0);
    throw new Error("ROLLBACK_TEST");
  }), /ROLLBACK_TEST/);
});

dbTest("transfer movement idempotency key is unique", async () => {
  await assert.rejects(prisma.$transaction(async (tx) => {
    const warehouses = await tx.warehouse.findMany({ take: 2 });
    const user = await tx.user.findFirstOrThrow({ where: { role: { name: "WAREHOUSE_STAFF" } } });
    const product = await tx.product.findFirstOrThrow();
    assert.equal(warehouses.length, 2);
    const transfer = await tx.transferRequest.create({ data: { fromWarehouseId: warehouses[0].id, toWarehouseId: warehouses[1].id, requestedBy: user.id, items: { create: { productId: product.id, quantity: 1 } } } });
    const key = `TEST-${Date.now()}`;
    await tx.transferMovement.create({ data: { transferRequestId: transfer.id, type: "DISPATCH", idempotencyKey: key, actorId: user.id } });
    await assert.rejects(tx.transferMovement.create({ data: { transferRequestId: transfer.id, type: "DISPATCH", idempotencyKey: key, actorId: user.id } }), (error) => error.code === "P2002");
    throw new Error("ROLLBACK_TEST");
  }), /ROLLBACK_TEST/);
});

dbTest("product serial is globally unique", async () => {
  await assert.rejects(prisma.$transaction(async (tx) => {
    const receiptItem = await tx.importReceiptItem.findFirstOrThrow();
    const serial = `SERIAL-TEST-${Date.now()}`;
    await tx.productSerial.create({ data: { serialNumber: serial, productId: receiptItem.productId, receiptItemId: receiptItem.id } });
    await assert.rejects(tx.productSerial.create({ data: { serialNumber: serial, productId: receiptItem.productId, receiptItemId: receiptItem.id } }), (error) => error.code === "P2002");
    throw new Error("ROLLBACK_TEST");
  }), /ROLLBACK_TEST/);
});

dbTest("supplier return item preserves mixed settlement rows", async () => {
  await assert.rejects(prisma.$transaction(async (tx) => {
    const user = await tx.user.findFirstOrThrow({ where: { role: { name: "OPERATIONS_MANAGER" } } });
    const warehouse = await tx.warehouse.findFirstOrThrow();
    const product = await tx.product.findFirstOrThrow();
    const supplier = await tx.supplier.findFirstOrThrow();
    const faulty = await tx.faultyProduct.create({ data: { warehouseId: warehouse.id, productId: product.id, reportedBy: user.id, quantity: 2, reason: "Settlement test" } });
    const returnCase = await tx.supplierReturnCase.create({ data: { code: `TEST-SR-${Date.now()}`, supplierId: supplier.id, warehouseId: warehouse.id, requestedBy: user.id } });
    const item = await tx.supplierReturnItem.create({ data: { caseId: returnCase.id, faultyProductId: faulty.id, productId: product.id, quantity: 2 } });
    const credit = await tx.supplierReturnSettlement.create({ data: { supplierReturnItemId: item.id, type: "CREDIT", quantity: 1, amount: 1000, recordedBy: user.id } });
    const replacement = await tx.supplierReturnSettlement.create({ data: { supplierReturnItemId: item.id, type: "REPLACEMENT", quantity: 1, amount: 0, recordedBy: user.id } });
    assert.equal(credit.type, "CREDIT");
    assert.equal(replacement.type, "REPLACEMENT");
    throw new Error("ROLLBACK_TEST");
  }), /ROLLBACK_TEST/);
});
