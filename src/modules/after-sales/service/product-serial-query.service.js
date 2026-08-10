import prisma from "@/config/prisma.js";
import { actor } from "./after-sales-query.service.js";

const caseSelect = {
  id: true,
  code: true,
  type: true,
  status: true,
  reason: true,
  requestedAt: true,
  completedAt: true,
};

async function getProductSerialHistory(userId, serialNumber) {
  const scope = await actor(userId);
  const caseWhere = scope.role === "CUSTOMER"
    ? { customerId: Number(userId) }
    : scope.branches
      ? { branchId: { in: scope.branches } }
      : {};

  const serial = await prisma.productSerial.findUnique({
    where: { serialNumber: String(serialNumber).trim() },
    include: {
      product: { select: { id: true, name: true, sku: true, thumbnail: true } },
      serviceCases: {
        where: caseWhere,
        select: caseSelect,
        orderBy: { requestedAt: "desc" },
      },
      originalReplacementLinks: {
        where: { case: caseWhere },
        select: { case: { select: caseSelect } },
      },
      issuedReplacementLinks: {
        where: { case: caseWhere },
        select: { case: { select: caseSelect } },
      },
      serviceHistory: {
        where: { afterSalesCase: caseWhere },
        orderBy: { occurredAt: "desc" },
      },
    },
  });

  if (!serial) {
    throw { status: 404, code: "DEVICE_HISTORY_NOT_FOUND", message: "Không tìm thấy lịch sử sửa chữa của thiết bị." };
  }

  const serviceCases = [
    ...serial.serviceCases,
    ...serial.originalReplacementLinks.map((link) => link.case),
    ...serial.issuedReplacementLinks.map((link) => link.case),
  ]
    .filter((item, index, items) => items.findIndex((candidate) => candidate.id === item.id) === index)
    .sort((left, right) => new Date(right.requestedAt) - new Date(left.requestedAt));

  if (!serviceCases.length && scope.role === "CUSTOMER") {
    throw { status: 404, code: "DEVICE_HISTORY_NOT_FOUND", message: "Không tìm thấy lịch sử sửa chữa của thiết bị." };
  }

  const { originalReplacementLinks, issuedReplacementLinks, ...result } = serial;
  return { ...result, serviceCases };
}

export { getProductSerialHistory };