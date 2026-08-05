const RESULT_STATUS = Object.freeze({
  NO_FAULT_FOUND: "READY_TO_RETURN",
  WARRANTY_ELIGIBLE: "WAITING_REPLACEMENT_APPROVAL",
  WARRANTY_REJECTED: "READY_TO_RETURN",
  OUT_OF_WARRANTY_SUPPLIER_RETURN: "WAITING_CUSTOMER_SUPPLIER_CONFIRMATION",
  OUT_OF_WARRANTY_PAID_REPAIR: "TECHNICAL_REPAIR_REVIEW_REQUIRED",
});

const WARRANTY_FAULT_CODES = Object.freeze([
  "Không lên nguồn", "Không sạc được", "Pin tụt nhanh", "Không hút hoặc lực hút yếu",
  "Motor không hoạt động", "Không quay về dock", "Dock không hoạt động", "Lỗi cảm biến",
  "Lỗi bánh xe", "Lỗi chổi chính", "Lỗi chổi cạnh", "Không kết nối Wi-Fi/ứng dụng",
  "Báo mã lỗi", "Tiếng động bất thường", "Rò rỉ nước", "Hư hỏng ngoại quan",
  "Lỗi bo mạch hoặc linh kiện điện", "Lỗi khác",
]);

const WARRANTY_INSPECTION_CHECKS = Object.freeze([
  "Ngoại quan", "Nguồn điện", "Pin", "Khả năng sạc", "Motor", "Khả năng hút",
  "Cảm biến", "Khả năng quay về dock", "Kết nối ứng dụng", "Dock", "Mã lỗi",
]);

const WARRANTY_CAUSE_CODES = Object.freeze([
  "MANUFACTURER_DEFECT", "SHIPPING_DAMAGE", "OUT_OF_WARRANTY", "INVALID_PURCHASE_PROOF",
  "SEAL_DAMAGED", "UNAUTHORIZED_REPAIR", "NORMAL_WEAR", "CUSTOMER_DAMAGE", "SERIAL_INVALID",
  "ANIMAL_OR_INSECT", "FORCE_MAJEURE", "MISUSE_OR_ENVIRONMENT", "NON_VN_MARKET",
  "UNAUTHORIZED_ACCESSORY", "NO_FAULT_FOUND",
]);

const WARRANTY_ELIGIBLE_CAUSES = new Set(["MANUFACTURER_DEFECT", "SHIPPING_DAMAGE"]);
const WARRANTY_REJECTION_CAUSES = new Set([
  "INVALID_PURCHASE_PROOF", "SEAL_DAMAGED", "UNAUTHORIZED_REPAIR", "NORMAL_WEAR",
  "CUSTOMER_DAMAGE", "SERIAL_INVALID", "ANIMAL_OR_INSECT", "FORCE_MAJEURE",
  "MISUSE_OR_ENVIRONMENT", "NON_VN_MARKET", "UNAUTHORIZED_ACCESSORY",
]);

function resolveInspectionStatus({ result, warrantyStatus, selectedFaultCodes = [], causeCode }) {
  if (!RESULT_STATUS[result]) throw new Error("Kết luận kiểm tra không hợp lệ");
  if (result !== "NO_FAULT_FOUND" && !selectedFaultCodes.length) throw new Error("Cần chọn ít nhất một lỗi phát hiện");
  if (!causeCode) throw new Error("Cần chọn nguyên nhân hư hỏng theo chính sách bảo hành");
  if (!WARRANTY_CAUSE_CODES.includes(causeCode)) throw new Error("Nguyên nhân hư hỏng không hợp lệ");
  if (result === "WARRANTY_ELIGIBLE" && warrantyStatus !== "ACTIVE") throw new Error("Sản phẩm đã hết bảo hành nên không thể kết luận đổi máy bảo hành");
  if (result === "WARRANTY_ELIGIBLE" && !WARRANTY_ELIGIBLE_CAUSES.has(causeCode)) throw new Error("Chỉ lỗi nhà sản xuất hoặc hư hỏng do vận chuyển mới đủ điều kiện bảo hành");
  if (result === "WARRANTY_REJECTED" && !WARRANTY_REJECTION_CAUSES.has(causeCode)) throw new Error("Kết luận từ chối phải chọn một nguyên nhân loại trừ bảo hành");
  if (result === "NO_FAULT_FOUND" && causeCode !== "NO_FAULT_FOUND") throw new Error("Kết luận không phát hiện lỗi không khớp với nguyên nhân");
  if (result === "OUT_OF_WARRANTY_SUPPLIER_RETURN" && warrantyStatus !== "EXPIRED") throw new Error("Sản phẩm còn bảo hành nên không thể chuyển theo luồng gửi nhà cung cấp ngoài bảo hành");
  if (result === "OUT_OF_WARRANTY_PAID_REPAIR" && warrantyStatus !== "EXPIRED") throw new Error("Sản phẩm còn bảo hành nên không thể đề xuất sửa có phí");
  if (["OUT_OF_WARRANTY_SUPPLIER_RETURN", "OUT_OF_WARRANTY_PAID_REPAIR"].includes(result) && causeCode !== "OUT_OF_WARRANTY") throw new Error("Sản phẩm hết hạn phải chọn nguyên nhân hết thời hạn bảo hành");
  return RESULT_STATUS[result];
}

function canStartInspection({ status, serialVerification }) {
  return ["PRODUCT_RECEIVED", "TECH_RECHECK_REQUIRED"].includes(status) && serialVerification === "MATCHED";
}

export { WARRANTY_CAUSE_CODES, WARRANTY_FAULT_CODES, WARRANTY_INSPECTION_CHECKS, canStartInspection, resolveInspectionStatus };
