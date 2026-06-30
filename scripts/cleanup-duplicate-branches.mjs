import prisma from "@/config/prisma.js";

async function one(sql, ...values) {
  return prisma.$queryRawUnsafe(sql, ...values);
}

async function execute(sql, ...values) {
  return prisma.$executeRawUnsafe(sql, ...values);
}

async function mergeInventory(sourceWarehouseId, targetWarehouseId) {
  await execute(
    `
      INSERT INTO inventories (warehouse_id, product_id, available_quantity, faulty_quantity, updated_at)
      SELECT $1, product_id, available_quantity, faulty_quantity, now()
      FROM inventories
      WHERE warehouse_id = $2
      ON CONFLICT (warehouse_id, product_id)
      DO UPDATE SET
        available_quantity = inventories.available_quantity + EXCLUDED.available_quantity,
        faulty_quantity = inventories.faulty_quantity + EXCLUDED.faulty_quantity,
        updated_at = now()
    `,
    targetWarehouseId,
    sourceWarehouseId,
  );

  await execute("DELETE FROM inventories WHERE warehouse_id = $1", sourceWarehouseId);
}

async function remapWarehouse(sourceWarehouseId, targetWarehouseId) {
  if (sourceWarehouseId === targetWarehouseId) return;

  await mergeInventory(sourceWarehouseId, targetWarehouseId);
  await execute("UPDATE inventory_transactions SET warehouse_id = $1 WHERE warehouse_id = $2", targetWarehouseId, sourceWarehouseId);
  await execute("UPDATE import_receipts SET warehouse_id = $1 WHERE warehouse_id = $2", targetWarehouseId, sourceWarehouseId);
  await execute("UPDATE faulty_products SET warehouse_id = $1 WHERE warehouse_id = $2", targetWarehouseId, sourceWarehouseId);
  await execute("UPDATE procurement_requests SET warehouse_id = $1 WHERE warehouse_id = $2", targetWarehouseId, sourceWarehouseId);
  await execute("UPDATE stocktakings SET warehouse_id = $1 WHERE warehouse_id = $2", targetWarehouseId, sourceWarehouseId);
  await execute("UPDATE transfer_requests SET from_warehouse_id = $1 WHERE from_warehouse_id = $2", targetWarehouseId, sourceWarehouseId);
  await execute("UPDATE transfer_requests SET to_warehouse_id = $1 WHERE to_warehouse_id = $2", targetWarehouseId, sourceWarehouseId);
  await execute("DELETE FROM warehouses WHERE id = $1", sourceWarehouseId);
}

async function mergeBranch(sourceBranchId, targetBranchId) {
  if (sourceBranchId === targetBranchId) return;

  const sourceWarehouses = await one(
    "SELECT id, name, type FROM warehouses WHERE branch_id = $1 ORDER BY id ASC",
    sourceBranchId,
  );

  for (const sourceWarehouse of sourceWarehouses) {
    const [targetWarehouse] = await one(
      "SELECT id FROM warehouses WHERE branch_id = $1 AND name = $2 ORDER BY id ASC LIMIT 1",
      targetBranchId,
      sourceWarehouse.name,
    );

    if (targetWarehouse) {
      await remapWarehouse(sourceWarehouse.id, targetWarehouse.id);
      continue;
    }

    await execute("UPDATE warehouses SET branch_id = $1 WHERE id = $2", targetBranchId, sourceWarehouse.id);
  }

  await execute(
    `
      INSERT INTO branch_staffs (branch_id, staff_id)
      SELECT $1, staff_id
      FROM branch_staffs
      WHERE branch_id = $2
      ON CONFLICT DO NOTHING
    `,
    targetBranchId,
    sourceBranchId,
  );
  await execute("DELETE FROM branch_staffs WHERE branch_id = $1", sourceBranchId);

  await execute("UPDATE branch_images SET branch_id = $1 WHERE branch_id = $2", targetBranchId, sourceBranchId);
  await execute("UPDATE shifts SET branch_id = $1 WHERE branch_id = $2", targetBranchId, sourceBranchId);
  await execute("UPDATE pos_orders SET branch_id = $1 WHERE branch_id = $2", targetBranchId, sourceBranchId);
  await execute("UPDATE orders SET branch_id = $1 WHERE branch_id = $2", targetBranchId, sourceBranchId);
  await execute("UPDATE customer_tickets SET branch_id = $1 WHERE branch_id = $2", targetBranchId, sourceBranchId);
  await execute("DELETE FROM branches WHERE id = $1", sourceBranchId);
}

async function cleanupDuplicateBranches() {
  const groups = await one(`
    SELECT COALESCE(email, lower(name)) AS key, array_agg(id ORDER BY id ASC) AS ids
    FROM branches
    GROUP BY COALESCE(email, lower(name))
    HAVING count(*) > 1
  `);

  const summary = [];

  for (const group of groups) {
    const [targetBranchId, ...sourceBranchIds] = group.ids.map(Number);
    for (const sourceBranchId of sourceBranchIds) {
      await mergeBranch(sourceBranchId, targetBranchId);
    }

    summary.push({
      key: group.key,
      kept: targetBranchId,
      removed: sourceBranchIds,
    });
  }

  return summary;
}

try {
  const summary = await cleanupDuplicateBranches();
  console.log(JSON.stringify({ duplicateBranchGroups: summary }, null, 2));
} finally {
  await prisma.$disconnect();
}
