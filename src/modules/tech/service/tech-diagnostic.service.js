import prisma from "@/config/prisma.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import { ROLES } from "@/shared/constants/roles.js";
import { assertFaultyProductTransition } from "@/modules/tech/domain/tech-workflow.policy.js";
import {
  buildDiagnosticMeta,
  mapDiagnostic,
  mapFaultyProduct,
  normalizeString,
} from "./tech-diagnostic.helpers.js";
import { findScopedFaultyProduct, getBranchIds } from "./tech-scope.service.js";

async function listDiagnostics(userId) {
  const branchIds = await getBranchIds(userId);
  const diagnostics = await prisma.diagnosticResult.findMany({
    where: branchIds ? { faultyProduct: { warehouse: { branchId: { in: branchIds } } } } : {},
    include: {
      technician: { select: { id: true, fullName: true, email: true } },
      faultyProduct: {
        select: {
          id: true,
          reason: true,
          status: true,
          quantity: true,
          createdAt: true,
          resolvedAt: true,
          warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
          product: { select: { id: true, name: true, sku: true, thumbnail: true } },
          reporter: { select: { id: true, fullName: true } },
          resolver: { select: { id: true, fullName: true } },
        },
      },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 100,
  });

  return diagnostics.map(mapDiagnostic);
}

async function saveDiagnostic(userId, payload) {
  const {
    diagnosticId,
    faultyProductId,
    issue,
    inspectionResult,
    classification,
    recommendation,
    evidenceUrls,
    inspectionFormCode,
    status,
    faultyStatus,
  } = payload;

  const { faultyProduct: scopedFaultyProduct } = await findScopedFaultyProduct(userId, faultyProductId);

  if (faultyStatus) {
    assertFaultyProductTransition({
      roleName: ROLES.TECHNICAL_STAFF,
      fromStatus: scopedFaultyProduct.status,
      toStatus: faultyStatus,
    });
  }

  const diagnostic = await prisma.$transaction(async (tx) => {
    const diagnosticPayload = {
      faultyProductId: Number(faultyProductId),
      technicianId: Number(userId),
      issue: normalizeString(issue),
      actionTaken: buildDiagnosticMeta({
        inspectionResult,
        classification,
        recommendation,
        evidenceUrls,
        inspectionFormCode,
        faultyStatus,
      }),
      status: status || "COMPLETED",
    };

    const saved = diagnosticId
      ? await tx.diagnosticResult.update({
          where: { id: Number(diagnosticId) },
          data: diagnosticPayload,
          include: {
            technician: { select: { id: true, fullName: true, email: true } },
            faultyProduct: {
              select: {
                id: true,
                reason: true,
                status: true,
                quantity: true,
                createdAt: true,
                resolvedAt: true,
                warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
                product: { select: { id: true, name: true, sku: true, thumbnail: true } },
                reporter: { select: { id: true, fullName: true } },
                resolver: { select: { id: true, fullName: true } },
              },
            },
          },
        })
      : await tx.diagnosticResult.create({
          data: diagnosticPayload,
          include: {
            technician: { select: { id: true, fullName: true, email: true } },
            faultyProduct: {
              select: {
                id: true,
                reason: true,
                status: true,
                quantity: true,
                createdAt: true,
                resolvedAt: true,
                warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
                product: { select: { id: true, name: true, sku: true, thumbnail: true } },
                reporter: { select: { id: true, fullName: true } },
                resolver: { select: { id: true, fullName: true } },
              },
            },
          },
        });

    if (faultyStatus) {
      await tx.faultyProduct.update({
        where: { id: Number(faultyProductId) },
        data: {
          status: faultyStatus,
          resolvedBy: faultyStatus === "RESOLVED" ? Number(userId) : null,
          resolvedAt: faultyStatus === "RESOLVED" ? new Date() : null,
        },
      });
    }

    return saved;
  });

  const refreshedFaultyProduct = await prisma.faultyProduct.findUnique({
    where: { id: Number(faultyProductId) },
    select: {
      id: true,
      quantity: true,
      reason: true,
      status: true,
      createdAt: true,
      resolvedAt: true,
      warehouse: { select: { id: true, name: true, branch: { select: { id: true, name: true } } } },
      product: { select: { id: true, name: true, sku: true, thumbnail: true } },
      reporter: { select: { id: true, fullName: true } },
      resolver: { select: { id: true, fullName: true } },
    },
  });

  await recordAudit({
    userId,
    module: "tech",
    action: "diagnostic.save",
    description: `Saved diagnostic for faulty product #${faultyProductId}`,
    newValue: {
      diagnosticId: diagnostic.id,
      faultyProductId: Number(faultyProductId),
      classification: classification || null,
      recommendation: recommendation || null,
      faultyStatus: faultyStatus || null,
    },
  });

  return {
    diagnostic: mapDiagnostic(diagnostic),
    faultyProduct: mapFaultyProduct(refreshedFaultyProduct),
  };
}

export { listDiagnostics, saveDiagnostic };
