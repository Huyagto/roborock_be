import prisma from "@/config/prisma.js";

function listBranchesDetailed() {
  return prisma.branch.findMany({
    include: {
      manager: { select: { id: true, fullName: true, email: true } },
      warehouses: { select: { id: true, name: true, type: true } },
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
}

function getBranch(id) {
  return prisma.branch.findUnique({
    where: { id: Number(id) },
    include: {
      manager: { select: { id: true, fullName: true, email: true } },
      warehouses: { select: { id: true, name: true, type: true } },
    },
  });
}

function findBranchByManagerId(managerId, excludeBranchId) {
  return prisma.branch.findFirst({
    where: {
      managerId: Number(managerId),
      ...(excludeBranchId ? { id: { not: Number(excludeBranchId) } } : {}),
    },
    select: { id: true, name: true },
  });
}

function createBranch(data) {
  const warehouseName = `Kho ${data.name}`.slice(0, 100);
  return prisma.$transaction(async (tx) => {
    const branch = await tx.branch.create({
      data: {
        ...data,
        warehouses: {
          create: {
            name: warehouseName,
            type: "BRANCH",
          },
        },
      },
      include: {
        manager: { select: { id: true, fullName: true, email: true } },
        warehouses: { select: { id: true, name: true, type: true } },
      },
    });
    const warehouse = branch.warehouses.find((item) => item.type === "BRANCH");
    const products = await tx.product.findMany({
      where: {
        deletedAt: null,
        status: "ACTIVE",
        displayStatus: { in: ["ACTIVE", "OUT_OF_STOCK"] },
      },
      select: { id: true },
    });

    if (warehouse && products.length) {
      await tx.inventory.createMany({
        data: products.map((product) => ({
          warehouseId: warehouse.id,
          productId: product.id,
          availableQuantity: 0,
        })),
        skipDuplicates: true,
      });
    }

    return branch;
  });
}

function updateBranch(id, data) {
  return prisma.branch.update({
    where: { id: Number(id) },
    data,
    include: {
      manager: { select: { id: true, fullName: true, email: true } },
      warehouses: { select: { id: true, name: true, type: true } },
    },
  });
}

export {
  createBranch,
  findBranchByManagerId,
  getBranch,
  listBranchesDetailed,
  updateBranch,
};
