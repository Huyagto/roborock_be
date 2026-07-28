import prisma from "@/config/prisma.js";
import { resolveAdministrativeAddressToGhn } from "@/modules/shipping/service/admin-address-mapper.service.js";
import {
  sortBranchesForCustomer,
  toCoordinate,
} from "./client-location-geo.service.js";

async function loadActiveBranchesWithStock(items, db = prisma) {
  const branches = await db.branch.findMany({
    where: { status: "ACTIVE" },
    select: {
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
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });

  if (!items.length) {
    return branches.map((branch) => {
      const primaryImage = branch.images[0] || null;

      return {
        ...branch,
        imageUrl: primaryImage?.imageUrl || null,
        heroImageUrl: primaryImage?.imageUrl || null,
        thumbnailUrl: primaryImage?.imageUrl || null,
        imageAlt: primaryImage?.alt || branch.name,
        latitude: branch.latitude == null ? null : Number(branch.latitude),
        longitude: branch.longitude == null ? null : Number(branch.longitude),
        stockStatus: null,
        availableQuantity: 0,
        requestedQuantity: 0,
      };
    });
  }

  const branchIds = branches.map((branch) => Number(branch.id));
  const productIds = [...new Set(items.map((item) => Number(item.productId)))];
  const stockRows = await db.inventory.groupBy({
    by: ["productId", "warehouseId"],
    where: {
      productId: { in: productIds },
      warehouse: { branchId: { in: branchIds } },
    },
    _sum: { availableQuantity: true },
  });
  const branchInventoryRows = await db.warehouse.findMany({
    where: { branchId: { in: branchIds } },
    select: { id: true, branchId: true },
  });
  const warehouseToBranchId = new Map(
    branchInventoryRows.map((row) => [Number(row.id), Number(row.branchId)]),
  );
  const branchProductStock = new Map();

  stockRows.forEach((row) => {
    const branchId = warehouseToBranchId.get(Number(row.warehouseId));
    if (!branchId) return;

    const stockKey = `${branchId}:${Number(row.productId)}`;
    branchProductStock.set(
      stockKey,
      (branchProductStock.get(stockKey) || 0) +
        Number(row._sum.availableQuantity || 0),
    );
  });

  return branches.map((branch) => {
    const primaryImage = branch.images[0] || null;
    const requestedQuantity = items.reduce(
      (sum, item) => sum + item.quantity,
      0,
    );
    const availableQuantity = items.reduce((sum, item) => {
      const available =
        branchProductStock.get(`${branch.id}:${item.productId}`) || 0;
      return sum + Math.min(available, item.quantity);
    }, 0);
    const isInStock = items.every(
      (item) =>
        (branchProductStock.get(`${branch.id}:${item.productId}`) || 0) >=
        item.quantity,
    );

    return {
      ...branch,
      imageUrl: primaryImage?.imageUrl || null,
      heroImageUrl: primaryImage?.imageUrl || null,
      thumbnailUrl: primaryImage?.imageUrl || null,
      imageAlt: primaryImage?.alt || branch.name,
      latitude: branch.latitude == null ? null : Number(branch.latitude),
      longitude: branch.longitude == null ? null : Number(branch.longitude),
      stockStatus: isInStock
        ? "IN_STOCK"
        : availableQuantity > 0
          ? "LOW_STOCK"
          : "OUT_OF_STOCK",
      availableQuantity,
      requestedQuantity,
    };
  });
}

async function resolveNearestBranchForOrder({ items, shipping, db = prisma }) {
  const branches = await loadActiveBranchesWithStock(items, db);
  const mappedAddress =
    shipping?.districtId && shipping?.wardCode
      ? null
      : await resolveAdministrativeAddressToGhn({
          provinceCode: shipping?.provinceId,
          provinceName: shipping?.provinceName,
          wardCode: shipping?.wardCode,
          wardName: shipping?.wardName,
        }).catch(() => null);
  const sortedBranches = sortBranchesForCustomer(branches, {
    address: shipping?.address,
    districtName: shipping?.districtName || mappedAddress?.ghnDistrictName,
    wardName: shipping?.wardName || mappedAddress?.ghnWardName,
    latitude: toCoordinate(shipping?.latitude),
    longitude: toCoordinate(shipping?.longitude),
  });

  if (!sortedBranches.length) {
    throw {
      status: 400,
      code: "BRANCH_NOT_AVAILABLE",
      message: "Khong tim thay chi nhanh dang hoat dong de xu ly don hang nay",
    };
  }

  return sortedBranches[0];
}

async function resolveNearestBranchForCustomerTicket(customerId, db = prisma) {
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

  const address = String(customer?.profiles?.[0]?.address || "").trim();
  if (!address) return null;

  try {
    return await resolveNearestBranchForOrder({
      items: [],
      shipping: { address },
      db,
    });
  } catch {
    return null;
  }
}

export {
  loadActiveBranchesWithStock,
  resolveNearestBranchForCustomerTicket,
  resolveNearestBranchForOrder,
};
