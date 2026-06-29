import prisma from "@/config/prisma.js";

const warehouses = await prisma.warehouse.findMany({
  include: { branch: true },
  orderBy: [{ branchId: "asc" }, { id: "asc" }],
});

const products = await prisma.product.findMany({
  where: { deletedAt: null },
  take: 24,
  orderBy: { id: "asc" },
});

if (!warehouses.length) {
  throw new Error("No warehouses found. Run the main seed first.");
}

if (!products.length) {
  throw new Error("No products found. Run the main seed first.");
}

for (const warehouse of warehouses) {
  for (const [index, product] of products.entries()) {
    const demoQuantity = index < 8 ? 80 : 30;

    await prisma.inventory.upsert({
      where: {
        uq_inventories_wh_prod: {
          warehouseId: warehouse.id,
          productId: product.id,
        },
      },
      update: {
        availableQuantity: demoQuantity,
        faultyQuantity: 0,
      },
      create: {
        warehouseId: warehouse.id,
        productId: product.id,
        availableQuantity: demoQuantity,
        faultyQuantity: 0,
      },
    });
  }
}

console.log(`Ensured demo inventory for ${warehouses.length} warehouses and ${products.length} products.`);

await prisma.$disconnect();
