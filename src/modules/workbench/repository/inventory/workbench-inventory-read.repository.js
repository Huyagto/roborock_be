import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";
import { proposeCustomerOrderAllocations } from "@/modules/inventory-workflows/service/allocation.service.js";
import {
  IMPORT_RECEIPT_ITEM_SELECT,
  PROCUREMENT_ITEM_SELECT,
  PROCUREMENT_REQUEST_WORKBENCH_SELECT,
  PRODUCT_BASIC_SELECT,
  PRODUCT_WITH_STOCK_PRICING_SELECT,
  SUPPLIER_BASIC_SELECT,
  TRANSFER_ITEM_SELECT,
  USER_NAME_EMAIL_SELECT,
  USER_NAME_SELECT,
  WAREHOUSE_WITH_BRANCH_SELECT,
} from "@/modules/workbench/repository/workbench.selectors.js";
import { notifyRole, notifyUsers } from "@/modules/workbench/repository/workbench-shared.repository.js";
import { WORKBENCH_TRANSACTION_OPTIONS } from "../workbench-transaction-options.js";

async function listInventory({ branchIds, warehouseId, search }) {
  const rows = await prisma.inventory.findMany({
    where: {
      ...(branchIds ? { warehouse: { branchId: { in: branchIds } } } : {}),
      ...(warehouseId ? { warehouseId: Number(warehouseId) } : {}),
      ...(search
        ? {
            OR: [
              { product: { name: { contains: search, mode: "insensitive" } } },
              { product: { sku: { contains: search, mode: "insensitive" } } },
            ],
          }
        : {}),
    },
    select: {
      id: true,
      availableQuantity: true,
      reservedQuantity: true,
      inTransitQuantity: true,
      faultyQuantity: true,
      updatedAt: true,
      warehouse: { select: WAREHOUSE_WITH_BRANCH_SELECT },
      product: { select: PRODUCT_WITH_STOCK_PRICING_SELECT },
    },
    orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    take: 120,
  });

  return rows.map((row) => {
    const availableQuantity = Math.max(Number(row.availableQuantity || 0), 0);
    const reservedQuantity = Math.max(Number(row.reservedQuantity || 0), 0);
    return {
      ...row,
      sellableQuantity: Math.min(
        availableQuantity,
        Math.max(availableQuantity - reservedQuantity, 0),
      ),
    };
  });
}

async function listInventoryTransactions({ branchIds, warehouseId, search, type }) {
  return prisma.inventoryTransaction.findMany({
    where: {
      ...(branchIds ? { warehouse: { branchId: { in: branchIds } } } : {}),
      ...(warehouseId ? { warehouseId: Number(warehouseId) } : {}),
      ...(type ? { type } : {}),
      ...(search
        ? {
            OR: [
              { product: { name: { contains: search, mode: "insensitive" } } },
              { product: { sku: { contains: search, mode: "insensitive" } } },
              { warehouse: { name: { contains: search, mode: "insensitive" } } },
            ],
          }
        : {}),
    },
      select: {
        id: true,
        type: true,
        quantity: true,
        createdAt: true,
      warehouse: { select: WAREHOUSE_WITH_BRANCH_SELECT },
      product: { select: PRODUCT_BASIC_SELECT },
      creator: { select: { id: true, fullName: true } },
      importReceiptId: true,
      transferRequestId: true,
      posOrderId: true,
      onlineOrderId: true,
      faultyProductId: true,
      stocktakingId: true,
    },
    orderBy: { createdAt: "desc" },
    take: 150,
  });
}

export { listInventory, listInventoryTransactions };
