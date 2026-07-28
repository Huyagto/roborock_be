import prisma from "@/config/prisma.js";
import {
  deriveOperationalBranchIds,
  findOperationalUserScope,
} from "@/shared/access/operational-scope.js";

async function getBranchIds(userId) {
  const userScope = await findOperationalUserScope(userId);
  if (!userScope) {
    throw { status: 404, message: "User not found", code: "RESOURCE_NOT_FOUND" };
  }
  return deriveOperationalBranchIds(userScope);
}

async function findScopedDiagnostic(userId, diagnosticId) {
  const branchIds = await getBranchIds(userId);
  const diagnostic = await prisma.diagnosticResult.findFirst({
    where: {
      id: Number(diagnosticId),
      ...(branchIds ? { faultyProduct: { warehouse: { branchId: { in: branchIds } } } } : {}),
    },
    include: {
      faultyProduct: {
        select: {
          id: true,
          warehouse: { select: { branchId: true } },
        },
      },
    },
  });

  if (!diagnostic) {
    throw { status: 404, message: "Diagnostic not found", code: "RESOURCE_NOT_FOUND" };
  }

  return diagnostic;
}

async function findScopedFaultyProduct(userId, faultyProductId) {
  const branchIds = await getBranchIds(userId);
  const faultyProduct = await prisma.faultyProduct.findFirst({
    where: {
      id: Number(faultyProductId),
      ...(branchIds ? { warehouse: { branchId: { in: branchIds } } } : {}),
    },
    select: {
      id: true,
      quantity: true,
      reason: true,
      status: true,
      createdAt: true,
      resolvedAt: true,
      reportedBy: true,
      warehouse: {
        select: {
          id: true,
          name: true,
          branch: { select: { id: true, name: true } },
        },
      },
      product: { select: { id: true, name: true, sku: true, thumbnail: true } },
      reporter: { select: { id: true, fullName: true } },
      resolver: { select: { id: true, fullName: true } },
    },
  });

  if (!faultyProduct) {
    throw { status: 404, message: "Faulty product not found", code: "RESOURCE_NOT_FOUND" };
  }

  return { branchIds, faultyProduct };
}

export {
  findScopedDiagnostic,
  findScopedFaultyProduct,
  getBranchIds,
};
