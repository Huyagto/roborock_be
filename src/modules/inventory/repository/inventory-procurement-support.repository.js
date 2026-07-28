import prisma from "@/config/prisma.js";
import {
  IMPORT_RECEIPT_ITEM_SELECT,
  WAREHOUSE_WITH_BRANCH_SELECT,
} from "@/modules/inventory/repository/inventory.selectors.js";

async function listImportReceipts({ branchIds }) {
  return prisma.importReceipt.findMany({
    where: branchIds ? { warehouse: { branchId: { in: branchIds } } } : {},
    select: {
      id: true,
      note: true,
      createdAt: true,
      warehouse: { select: WAREHOUSE_WITH_BRANCH_SELECT },
      supplier: { select: { id: true, name: true } },
      creator: { select: { id: true, fullName: true } },
      items: { select: IMPORT_RECEIPT_ITEM_SELECT },
    },
    orderBy: { createdAt: "desc" },
    take: 80,
  });
}

async function listSuppliers() {
  return prisma.supplier.findMany({
    select: { id: true, name: true },
    orderBy: { name: "asc" },
    take: 50,
  });
}

export { listImportReceipts, listSuppliers };
