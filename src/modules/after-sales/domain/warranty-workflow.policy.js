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

function resolveInspectionStatus({ result, warrantyStatus, selectedFaultCodes = [] }) {
  if (!RESULT_STATUS[result]) throw new Error("Unsupported warranty inspection result");
  if (result !== "NO_FAULT_FOUND" && !selectedFaultCodes.length) throw new Error("At least one fault code is required");
  if (result === "WARRANTY_ELIGIBLE" && warrantyStatus !== "ACTIVE") throw new Error("Expired product is not warranty eligible");
  if (result === "OUT_OF_WARRANTY_SUPPLIER_RETURN" && warrantyStatus !== "EXPIRED") throw new Error("Out-of-warranty supplier return requires expired coverage");
  if (result === "OUT_OF_WARRANTY_PAID_REPAIR" && warrantyStatus !== "EXPIRED") throw new Error("Paid external repair requires expired coverage");
  return RESULT_STATUS[result];
}

function canStartInspection({ status, serialVerification }) {
  return ["PRODUCT_RECEIVED", "TECH_RECHECK_REQUIRED"].includes(status) && serialVerification === "MATCHED";
}

export { WARRANTY_FAULT_CODES, WARRANTY_INSPECTION_CHECKS, canStartInspection, resolveInspectionStatus };
