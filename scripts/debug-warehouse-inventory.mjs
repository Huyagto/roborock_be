import prisma from "@/config/prisma.js";

const email = String(process.argv[2] || "").trim();

if (!email) {
  throw new Error("Usage: node scripts/debug-warehouse-inventory.mjs <staff-email>");
}

const user = await prisma.user.findUnique({
  where: { email },
  include: {
    role: true,
    branchStaffs: { include: { branch: true } },
    managedBranches: true,
  },
});

if (!user) {
  throw new Error(`User not found: ${email}`);
}

const branchIds = [
  ...new Set([
    ...user.branchStaffs.map((item) => item.branchId),
    ...user.managedBranches.map((item) => item.id),
  ]),
];

const warehouses = await prisma.warehouse.findMany({
  where: branchIds.length ? { branchId: { in: branchIds } } : {},
  include: { branch: true },
  orderBy: [{ branchId: "asc" }, { id: "asc" }],
});

const inventoryRows = await prisma.inventory.findMany({
  where: branchIds.length ? { warehouse: { branchId: { in: branchIds } } } : {},
  include: {
    warehouse: { include: { branch: true } },
    product: true,
  },
  take: 10,
  orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
});

const inventoryCount = await prisma.inventory.count({
  where: branchIds.length ? { warehouse: { branchId: { in: branchIds } } } : {},
});

console.log(JSON.stringify({
  user: {
    id: user.id,
    email: user.email,
    role: user.role.name,
    branchStaffs: user.branchStaffs.map((item) => ({
      branchId: item.branchId,
      branchName: item.branch.name,
    })),
    managedBranches: user.managedBranches.map((branch) => ({
      branchId: branch.id,
      branchName: branch.name,
    })),
  },
  branchIds,
  warehouses: warehouses.map((warehouse) => ({
    id: warehouse.id,
    name: warehouse.name,
    branchId: warehouse.branchId,
    branchName: warehouse.branch.name,
  })),
  inventoryCount,
  recentInventory: inventoryRows.map((item) => ({
    id: item.id,
    warehouse: item.warehouse.name,
    branch: item.warehouse.branch.name,
    product: item.product.name,
    sku: item.product.sku,
    availableQuantity: item.availableQuantity,
  })),
}, null, 2));

await prisma.$disconnect();
