import prisma from "@/config/prisma.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import { ROLES } from "@/shared/constants/roles.js";
import { deriveBranchIds, findUserScope } from "@/modules/workbench/repository/workbench.repository.js";
import { uploadImage, uploadVideo, cloudinary } from "@/config/cloudinary.js";

const BRANCH_SCOPED_TECH_TARGETS = new Set([ROLES.STORE_SUPERVISOR, ROLES.TECHNICAL_STAFF]);
const ISSUE_CLASSIFICATIONS = new Set(["USER_ERROR", "TECHNICAL_ERROR", "MANUFACTURER_ERROR"]);
const HANDLING_RECOMMENDATIONS = new Set(["REPAIR", "REPLACE", "SEND_VENDOR", "WARRANTY_REJECTED"]);
const FAULTY_STATUSES = new Set(["PENDING", "REPAIRING", "WARRANTY", "DISPOSAL", "DESTROYED", "RESOLVED"]);
const DIAGNOSTIC_STATUSES = new Set(["DRAFT", "IN_PROGRESS", "COMPLETED", "ESCALATED"]);

function normalizeString(value) {
  if (value == null) return "";
  return String(value).trim();
}

function normalizeEvidenceUrls(value) {
  const rawItems = Array.isArray(value)
    ? value
    : normalizeString(value)
      .split(/\r?\n|,/)
      .map((item) => item.trim());

  return rawItems.filter(Boolean).slice(0, 10);
}

function parseDiagnosticMeta(actionTaken) {
  if (!actionTaken) return {};

  try {
    const parsed = JSON.parse(actionTaken);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return { inspectionResult: actionTaken };
  }
}

function buildDiagnosticMeta(payload = {}) {
  return JSON.stringify({
    summary: normalizeString(payload.summary || payload.inspectionResult || payload.actionTaken),
    inspectionResult: normalizeString(payload.inspectionResult || payload.actionTaken),
    classification: ISSUE_CLASSIFICATIONS.has(payload.classification) ? payload.classification : null,
    recommendation: HANDLING_RECOMMENDATIONS.has(payload.recommendation) ? payload.recommendation : null,
    evidenceUrls: normalizeEvidenceUrls(payload.evidenceUrls),
    inspectionFormCode: normalizeString(payload.inspectionFormCode),
    escalationTarget: normalizeString(payload.escalationTarget),
    escalationNote: normalizeString(payload.escalationNote),
    faultyStatus: FAULTY_STATUSES.has(payload.faultyStatus) ? payload.faultyStatus : null,
  });
}

function mapFaultyProduct(item) {
  if (!item) return null;

  return {
    id: item.id,
    quantity: item.quantity,
    reason: item.reason,
    status: item.status,
    createdAt: item.createdAt,
    resolvedAt: item.resolvedAt,
    warehouse: item.warehouse,
    product: item.product,
    reporter: item.reporter,
    resolver: item.resolver,
  };
}

function mapDiagnostic(item) {
  const meta = parseDiagnosticMeta(item.actionTaken);
  return {
    id: item.id,
    faultyProductId: item.faultyProductId,
    technicianId: item.technicianId,
    issue: item.issue,
    status: item.status,
    createdAt: item.createdAt,
    actionTaken: item.actionTaken,
    inspectionResult: normalizeString(meta.inspectionResult || meta.summary || item.actionTaken),
    classification: normalizeString(meta.classification),
    recommendation: normalizeString(meta.recommendation),
    evidenceUrls: normalizeEvidenceUrls(meta.evidenceUrls),
    inspectionFormCode: normalizeString(meta.inspectionFormCode),
    escalationTarget: normalizeString(meta.escalationTarget),
    escalationNote: normalizeString(meta.escalationNote),
    faultyStatus: normalizeString(meta.faultyStatus),
    technician: item.technician,
    faultyProduct: item.faultyProduct
      ? {
          id: item.faultyProduct.id,
          reason: item.faultyProduct.reason,
          status: item.faultyProduct.status,
          createdAt: item.faultyProduct.createdAt,
          resolvedAt: item.faultyProduct.resolvedAt,
          warehouse: item.faultyProduct.warehouse,
          product: item.faultyProduct.product,
          reporter: item.faultyProduct.reporter,
          resolver: item.faultyProduct.resolver,
        }
      : null,
  };
}

async function getBranchIds(userId) {
  const userScope = await findUserScope(userId);
  if (!userScope) {
    throw { status: 404, message: "User not found", code: "RESOURCE_NOT_FOUND" };
  }
  return deriveBranchIds(userScope);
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

async function listAppointments(req, res) {
  const appointments = await prisma.appointment.findMany({
    include: {
      customer: {
        select: {
          id: true,
          fullName: true,
          email: true,
          profiles: {
            select: { phone: true },
            orderBy: { isDefault: "desc" },
            take: 1,
          },
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  res.json(
    appointments.map((appointment) => ({
      ...appointment,
      customer: appointment.customer
        ? {
            id: appointment.customer.id,
            fullName: appointment.customer.fullName,
            email: appointment.customer.email,
            phone: appointment.customer.profiles?.[0]?.phone || "",
          }
        : null,
    })),
  );
}

async function listDiagnostics(req, res) {
  const branchIds = await getBranchIds(req.user.id);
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

  res.json(diagnostics.map(mapDiagnostic));
}

async function saveDiagnostic(req, res) {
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
  } = req.body || {};

  if (!faultyProductId || !normalizeString(issue) || !normalizeString(inspectionResult)) {
    throw { status: 400, message: "faultyProductId, issue và inspectionResult là bắt buộc", code: "VALIDATION_ERROR" };
  }

  if (classification && !ISSUE_CLASSIFICATIONS.has(classification)) {
    throw { status: 400, message: "Invalid classification", code: "VALIDATION_ERROR" };
  }

  if (recommendation && !HANDLING_RECOMMENDATIONS.has(recommendation)) {
    throw { status: 400, message: "Invalid recommendation", code: "VALIDATION_ERROR" };
  }

  if (status && !DIAGNOSTIC_STATUSES.has(status)) {
    throw { status: 400, message: "Invalid diagnostic status", code: "VALIDATION_ERROR" };
  }

  if (faultyStatus && !FAULTY_STATUSES.has(faultyStatus)) {
    throw { status: 400, message: "Invalid faulty status", code: "VALIDATION_ERROR" };
  }

  const { faultyProduct } = await findScopedFaultyProduct(req.user.id, faultyProductId);

  const diagnostic = await prisma.$transaction(async (tx) => {
    const diagnosticPayload = {
      faultyProductId: Number(faultyProductId),
      technicianId: Number(req.user.id),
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
          resolvedBy: faultyStatus === "RESOLVED" ? Number(req.user.id) : null,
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
    userId: req.user.id,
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

  res.json({
    diagnostic: mapDiagnostic(diagnostic),
    faultyProduct: mapFaultyProduct(refreshedFaultyProduct),
  });
}

async function escalateCase(req, res) {
  const { faultyProductId, targetRole, note } = req.body || {};
  if (!faultyProductId || !targetRole) {
    throw { status: 400, message: "faultyProductId và targetRole là bắt buộc", code: "VALIDATION_ERROR" };
  }

  if (![ROLES.STORE_SUPERVISOR, ROLES.OPERATIONS_MANAGER, ROLES.BOD].includes(targetRole)) {
    throw { status: 400, message: "Invalid escalation target", code: "VALIDATION_ERROR" };
  }

  const { faultyProduct } = await findScopedFaultyProduct(req.user.id, faultyProductId);
  const branchId = faultyProduct.warehouse?.branch?.id ? Number(faultyProduct.warehouse.branch.id) : null;

  const targetUsers = await prisma.user.findMany({
    where: {
      status: "ACTIVE",
      role: { name: targetRole },
      ...(branchId && BRANCH_SCOPED_TECH_TARGETS.has(targetRole)
        ? {
            OR: [
              { branchStaffs: { some: { branchId } } },
              { managedBranches: { some: { id: branchId } } },
            ],
          }
        : {}),
    },
    select: { id: true },
  });

  if (targetUsers.length) {
    await prisma.notification.createMany({
      data: targetUsers.map((user) => ({
        userId: user.id,
        title: `Yêu cầu xử lý hàng lỗi #${faultyProduct.id}`,
        message: [
          `Sản phẩm: ${faultyProduct.product?.name || "-"}`,
          `Chi nhánh: ${faultyProduct.warehouse?.branch?.name || "-"}`,
          `Lý do: ${faultyProduct.reason || "-"}`,
          normalizeString(note),
        ].filter(Boolean).join("\n"),
      })),
    });
  }

  await recordAudit({
    userId: req.user.id,
    module: "tech",
    action: "case.escalate",
    description: `Escalated faulty product #${faultyProduct.id} to ${targetRole}`,
    newValue: {
      faultyProductId: faultyProduct.id,
      targetRole,
      note: normalizeString(note) || null,
    },
  });

  res.json({
    faultyProductId: faultyProduct.id,
    targetRole,
    notifiedCount: targetUsers.length,
  });
}

async function listParts(req, res) {
  const parts = await prisma.part.findMany({
    orderBy: { name: "asc" },
    take: 50,
  });
  res.json(parts);
}

async function listDiagnosticEvidence(req, res) {
  await findScopedDiagnostic(req.user.id, req.params.id);
  const assets = await prisma.mediaAsset.findMany({
    where: {
      sourceRefs: {
        path: ["diagnosticId"],
        equals: Number(req.params.id),
      },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  res.json(assets);
}

async function uploadDiagnosticEvidence(req, res) {
  const diagnostic = await findScopedDiagnostic(req.user.id, req.params.id);
  const files = Array.isArray(req.files) ? req.files : [];
  if (!files.length) {
    throw { status: 400, message: "At least one file is required", code: "VALIDATION_ERROR" };
  }

  const uploadedAssets = [];
  for (const file of files.slice(0, 10)) {
    const isVideo = file.mimetype?.startsWith("video/");
    const cloudinaryUrl = isVideo
      ? await uploadVideo(file.buffer, "roborock/tech-evidence")
      : await uploadImage(file.buffer, "roborock/tech-evidence");

    const created = await prisma.mediaAsset.create({
      data: {
        publicPath: cloudinaryUrl,
        localPath: null,
        fileName: file.originalname,
        mediaType: isVideo ? "VIDEO" : "IMAGE",
        mimeType: file.mimetype,
        sizeBytes: file.size,
        cloudinaryUrl,
        sourceRefs: {
          diagnosticId: Number(diagnostic.id),
          faultyProductId: Number(diagnostic.faultyProductId),
          uploadedBy: Number(req.user.id),
        },
      },
    });

    uploadedAssets.push(created);
  }

  const meta = parseDiagnosticMeta(diagnostic.actionTaken);
  const evidenceUrls = [
    ...normalizeEvidenceUrls(meta.evidenceUrls),
    ...uploadedAssets.map((asset) => asset.cloudinaryUrl),
  ];

  await prisma.diagnosticResult.update({
    where: { id: Number(diagnostic.id) },
    data: {
      actionTaken: buildDiagnosticMeta({
        ...meta,
        inspectionResult: meta.inspectionResult || meta.summary || diagnostic.issue,
        classification: meta.classification,
        recommendation: meta.recommendation,
        evidenceUrls,
        inspectionFormCode: meta.inspectionFormCode,
        escalationTarget: meta.escalationTarget,
        escalationNote: meta.escalationNote,
        faultyStatus: meta.faultyStatus,
      }),
    },
  });

  await recordAudit({
    userId: req.user.id,
    module: "tech",
    action: "diagnostic.evidence.upload",
    description: `Uploaded evidence for diagnostic #${diagnostic.id}`,
    newValue: { diagnosticId: diagnostic.id, assetIds: uploadedAssets.map((asset) => asset.id) },
  });

  res.json(uploadedAssets);
}

async function deleteDiagnosticEvidence(req, res) {
  const diagnostic = await findScopedDiagnostic(req.user.id, req.params.id);
  const asset = await prisma.mediaAsset.findFirst({
    where: {
      id: Number(req.params.assetId),
      sourceRefs: {
        path: ["diagnosticId"],
        equals: Number(diagnostic.id),
      },
    },
  });

  if (!asset) {
    throw { status: 404, message: "Evidence asset not found", code: "RESOURCE_NOT_FOUND" };
  }

  if (asset.publicId) {
    await cloudinary.uploader.destroy(asset.publicId, {
      resource_type: asset.mediaType === "VIDEO" ? "video" : "image",
      invalidate: true,
    });
  }

  await prisma.mediaAsset.delete({ where: { id: asset.id } });

  const refreshed = await prisma.diagnosticResult.findUnique({ where: { id: Number(diagnostic.id) } });
  const meta = parseDiagnosticMeta(refreshed?.actionTaken);
  const evidenceUrls = normalizeEvidenceUrls(meta.evidenceUrls).filter((url) => url !== asset.cloudinaryUrl);

  await prisma.diagnosticResult.update({
    where: { id: Number(diagnostic.id) },
    data: {
      actionTaken: buildDiagnosticMeta({
        ...meta,
        inspectionResult: meta.inspectionResult || meta.summary || refreshed?.issue,
        classification: meta.classification,
        recommendation: meta.recommendation,
        evidenceUrls,
        inspectionFormCode: meta.inspectionFormCode,
        escalationTarget: meta.escalationTarget,
        escalationNote: meta.escalationNote,
        faultyStatus: meta.faultyStatus,
      }),
    },
  });

  await recordAudit({
    userId: req.user.id,
    module: "tech",
    action: "diagnostic.evidence.delete",
    description: `Deleted evidence asset #${asset.id} from diagnostic #${diagnostic.id}`,
    oldValue: { assetId: asset.id, url: asset.cloudinaryUrl },
  });

  res.json({ deleted: true, assetId: asset.id });
}

export default {
  listAppointments,
  listDiagnostics,
  saveDiagnostic,
  escalateCase,
  listParts,
  listDiagnosticEvidence,
  uploadDiagnosticEvidence,
  deleteDiagnosticEvidence,
};
