import { uploadImage } from "@/config/cloudinary.js";

async function uploadInventoryEvidenceImage(userId, file) {
  if (!file?.buffer) {
    throw {
      status: 400,
      code: "INVENTORY_EVIDENCE_REQUIRED",
      message: "Vui lòng chọn ảnh minh chứng xuất hoặc nhập kho",
    };
  }

  const url = await uploadImage(file.buffer, "roborock/inventory-evidence");
  return {
    url,
    fileName: file.originalname,
    uploadedBy: Number(userId),
  };
}

export { uploadInventoryEvidenceImage };
