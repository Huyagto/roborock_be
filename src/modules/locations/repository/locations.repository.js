import prisma from "@/config/prisma.js";

const activeBranchSelect = {
  id: true,
  name: true,
  address: true,
  city: true,
  district: true,
  phone: true,
  email: true,
  openingHours: true,
  mapEmbedUrl: true,
  latitude: true,
  longitude: true,
  storeType: true,
  status: true,
  sortOrder: true,
  images: {
    select: {
      imageUrl: true,
      alt: true,
      sortOrder: true,
    },
    orderBy: { sortOrder: "asc" },
  },
};

async function listActiveBranches(db = prisma) {
  return db.branch.findMany({
    where: { status: "ACTIVE" },
    select: activeBranchSelect,
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
}

async function listInventoryByProductAndWarehouse(
  { branchIds, productIds },
  db = prisma,
) {
  return db.inventory.groupBy({
    by: ["productId", "warehouseId"],
    where: {
      productId: { in: productIds },
      warehouse: { branchId: { in: branchIds } },
    },
    _sum: { availableQuantity: true },
  });
}

async function listBranchWarehouses(branchIds, db = prisma) {
  return db.warehouse.findMany({
    where: { branchId: { in: branchIds } },
    select: { id: true, branchId: true },
  });
}

async function findShippingProducts(productIds, db = prisma) {
  if (!productIds.length) return [];

  return db.product.findMany({
    where: { id: { in: productIds } },
    select: { id: true, weight: true, priceOnline: true },
  });
}

async function findCustomerDefaultAddress(customerId, db = prisma) {
  const customer = await db.user.findUnique({
    where: { id: Number(customerId) },
    select: {
      profiles: {
        select: { address: true, isDefault: true },
        orderBy: { isDefault: "desc" },
        take: 1,
      },
    },
  });

  return String(customer?.profiles?.[0]?.address || "").trim();
}

export {
  findCustomerDefaultAddress,
  findShippingProducts,
  listActiveBranches,
  listBranchWarehouses,
  listInventoryByProductAndWarehouse,
};
