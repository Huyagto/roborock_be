import prisma from "@/config/prisma.js";
import { uploadImage, uploadVideo, cloudinary } from "@/config/cloudinary.js";
import { recordAudit } from "@/shared/audit/audit.service.js";
import {
  buildDiagnosticMeta,
  normalizeEvidenceUrls,
  parseDiagnosticMeta,
} from "./tech-diagnostic.helpers.js";
import { findScopedDiagnostic } from "./tech-scope.service.js";

async function listDiagnosticEvidence(userId, diagnosticId) {
  await findScopedDiagnostic(userId, diagnosticId);
  const assets = await prisma.mediaAsset.findMany({
    where: {
      sourceRefs: {
        path: ["diagnosticId"],
        equals: Number(diagnosticId),
      },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  return assets;
}

async function uploadDiagnosticEvidence(userId, diagnosticId, inputFiles) {
  const diagnostic = await findScopedDiagnostic(userId, diagnosticId);
  const files = Array.isArray(inputFiles) ? inputFiles : [];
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
          uploadedBy: Number(userId),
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
    userId,
    module: "tech",
    action: "diagnostic.evidence.upload",
    description: `Uploaded evidence for diagnostic #${diagnostic.id}`,
    newValue: { diagnosticId: diagnostic.id, assetIds: uploadedAssets.map((asset) => asset.id) },
  });

  return uploadedAssets;
}

async function deleteDiagnosticEvidence(userId, diagnosticId, assetId) {
  const diagnostic = await findScopedDiagnostic(userId, diagnosticId);
  const asset = await prisma.mediaAsset.findFirst({
    where: {
      id: Number(assetId),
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
    userId,
    module: "tech",
    action: "diagnostic.evidence.delete",
    description: `Deleted evidence asset #${asset.id} from diagnostic #${diagnostic.id}`,
    oldValue: { assetId: asset.id, url: asset.cloudinaryUrl },
  });

  return { deleted: true, assetId: asset.id };
}

export {
  deleteDiagnosticEvidence,
  listDiagnosticEvidence,
  uploadDiagnosticEvidence,
};
