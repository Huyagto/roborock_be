import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";
import { listDeviceUnits } from "@/shared/domain/device-code.js";

import { buildWarrantyCoverage } from "../domain/warranty-coverage.js";
import { classifyCustomerLookup } from "../domain/walk-in-repair.js";
import { create } from "./after-sales-creation.service.js";

async function technicalWalkInActor(userId) {
  const user = await prisma.user.findUnique({ where: { id: Number(userId) }, select: { id: true, status: true, role: { select: { name: true } }, branchStaffs: { where: { branch: { status: "ACTIVE" } }, select: { branch: { select: { id: true, name: true } } } } } });
  if (!user || user.status !== "ACTIVE" || user.role?.name !== ROLES.TECHNICAL_STAFF) throw { status: 403, code: "TECHNICAL_WALK_IN_DENIED", message: "Only active Technical staff can use walk-in repair" };
  const branches = [...new Map(user.branchStaffs.map(({ branch }) => [branch.id, branch])).values()];
  if (branches.length !== 1) throw { status: 409, code: "TECHNICAL_BRANCH_AMBIGUOUS", message: "Technical staff must belong to exactly one active branch" };
  return { user, branch: branches[0] };
}

function customerLookupResult(customer) {
  const profile = customer.profiles?.find((item) => item.isDefault) || customer.profiles?.[0] || null;
  return { id: customer.id, fullName: customer.fullName, email: customer.email, phone: profile?.phone || null, address: profile?.address || null, status: customer.status };
}

async function lookupWalkInCustomer(userId, query) {
  await technicalWalkInActor(userId);
  const lookup = classifyCustomerLookup(query);
  const matches = await prisma.user.findMany({ where: { email: { equals: lookup.value, mode: "insensitive" }, deletedAt: null, role: { name: "CUSTOMER" } }, select: { id: true }, take: 2 });
  const customerIds = matches.map((item) => item.id);
  if (!customerIds.length) throw { status: 404, code: "CUSTOMER_NOT_FOUND", message: "Không tìm thấy khách hàng theo email này" };
  if (customerIds.length > 1) throw { status: 409, code: "CUSTOMER_CONTACT_DUPLICATED", message: "Có nhiều khách hàng trùng email; cần xử lý dữ liệu trước khi tiếp tục" };
  const customer = await prisma.user.findUnique({ where: { id: customerIds[0] }, select: { id: true, fullName: true, email: true, status: true, profiles: { select: { phone: true, address: true, isDefault: true }, orderBy: [{ isDefault: "desc" }, { id: "asc" }] } } });
  return customerLookupResult(customer);
}

async function listWalkInCustomerOrders(userId, customerId) {
  await technicalWalkInActor(userId);
  const customer = await prisma.user.findFirst({ where: { id: Number(customerId), deletedAt: null, role: { name: "CUSTOMER" } }, select: { id: true } });
  if (!customer) throw { status: 404, code: "CUSTOMER_NOT_FOUND", message: "Customer not found" };
  const paidStatuses = ["SUCCEEDED", "PARTIALLY_REFUNDED"];
  const [onlineOrders, posOrders] = await Promise.all([
    prisma.order.findMany({ where: { customerId: customer.id, status: "DELIVERED", payments: { some: { status: { in: paidStatuses } } } }, select: { id: true, code: true, status: true, totalAmount: true, deliveredAt: true, createdAt: true, branch: { select: { id: true, name: true } }, items: { select: { id: true, productId: true, quantity: true, price: true, warrantyMonthsAtPurchase: true, serials: { select: { serialNumber: true }, orderBy: { id: "asc" } }, product: { select: { id: true, name: true, sku: true, thumbnail: true, warrantyMonths: true } } } } }, orderBy: { deliveredAt: "desc" } }),
    prisma.posOrder.findMany({ where: { customerId: customer.id, status: "COMPLETED", payments: { some: { status: { in: paidStatuses } } } }, select: { id: true, status: true, totalAmount: true, createdAt: true, branch: { select: { id: true, name: true } }, items: { select: { id: true, productId: true, quantity: true, price: true, warrantyMonthsAtPurchase: true, serials: { select: { serialNumber: true }, orderBy: { id: "asc" } }, product: { select: { id: true, name: true, sku: true, thumbnail: true, warrantyMonths: true } } } } }, orderBy: { createdAt: "desc" } }),
  ]);
  const mapOrder = (sourceType, order) => {
    const completedAt = sourceType === "ONLINE" ? order.deliveredAt || order.createdAt : order.createdAt;
    return { sourceType, id: order.id, code: sourceType === "ONLINE" ? order.code : `POS-${order.id}`, status: order.status, totalAmount: Number(order.totalAmount), completedAt, branch: order.branch, items: order.items.map((item) => {
      const coverage = buildWarrantyCoverage(completedAt, item.warrantyMonthsAtPurchase ?? item.product.warrantyMonths ?? 24);
      return { ...item, price: Number(item.price), deviceUnits: listDeviceUnits(sourceType, item), coverage: { ...coverage, mainDevice: { ...coverage.mainDevice, daysRemaining: Math.ceil((new Date(coverage.mainDevice.expiresAt).getTime() - Date.now()) / 86_400_000) } } };
    }) };
  };
  return [...onlineOrders.map((order) => mapOrder("ONLINE", order)), ...posOrders.map((order) => mapOrder("POS", order))].sort((left, right) => new Date(right.completedAt) - new Date(left.completedAt));
}

async function listTechnicalCustomerDevices(userId, customerId) {
  await technicalWalkInActor(userId);
  const customer = await prisma.user.findFirst({
    where: { id: Number(customerId), deletedAt: null, role: { name: "CUSTOMER" } },
    select: { id: true },
  });
  if (!customer) throw { status: 404, code: "CUSTOMER_NOT_FOUND", message: "Không tìm thấy khách hàng." };

  const serials = await prisma.productSerial.findMany({
    where: {
      OR: [
        { orderItem: { is: { order: { is: { customerId: customer.id } } } } },
        { posOrderItem: { is: { posOrder: { is: { customerId: customer.id } } } } },
        { serviceCases: { some: { customerId: customer.id } } },
        { originalReplacementLinks: { some: { case: { customerId: customer.id } } } },
        { issuedReplacementLinks: { some: { case: { customerId: customer.id } } } },
      ],
    },
    select: {
      id: true,
      serialNumber: true,
      product: { select: { id: true, name: true, sku: true, thumbnail: true, warrantyMonths: true } },
      orderItem: {
        select: {
          warrantyMonthsAtPurchase: true,
          order: {
            select: {
              id: true,
              code: true,
              createdAt: true,
              deliveredAt: true,
              branch: { select: { id: true, name: true } },
            },
          },
        },
      },
      posOrderItem: {
        select: {
          warrantyMonthsAtPurchase: true,
          posOrder: {
            select: {
              id: true,
              createdAt: true,
              branch: { select: { id: true, name: true } },
            },
          },
        },
      },
      serviceCases: {
        where: { customerId: customer.id },
        select: { id: true, code: true, status: true, requestedAt: true },
        orderBy: { requestedAt: "desc" },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return serials.map((serial) => {
    const onlineOrder = serial.orderItem?.order;
    const posOrder = serial.posOrderItem?.posOrder;
    const completedAt = onlineOrder?.deliveredAt || onlineOrder?.createdAt || posOrder?.createdAt || null;
    const warrantyMonths = serial.orderItem?.warrantyMonthsAtPurchase
      ?? serial.posOrderItem?.warrantyMonthsAtPurchase
      ?? serial.product.warrantyMonths
      ?? 24;
    const coverage = completedAt ? buildWarrantyCoverage(completedAt, warrantyMonths).mainDevice : null;
    return {
      id: serial.id,
      serialNumber: serial.serialNumber,
      product: serial.product,
      order: onlineOrder
        ? { id: onlineOrder.id, code: onlineOrder.code, sourceType: "ONLINE", completedAt, branch: onlineOrder.branch }
        : posOrder
          ? { id: posOrder.id, code: "POS-" + posOrder.id, sourceType: "POS", completedAt, branch: posOrder.branch }
          : null,
      coverage,
      caseCount: serial.serviceCases.length,
      latestCase: serial.serviceCases[0] || null,
    };
  });
}
async function createWalkInRepair(userId, payload) {
  const { user, branch } = await technicalWalkInActor(userId);
  return create(userId, {
    customerId: payload.customerId,
    orderId: payload.orderId,
    posOrderId: payload.posOrderId,
    orderItemId: payload.orderItemId,
    posOrderItemId: payload.posOrderItemId,
    productId: payload.productId,
    type: "WARRANTY",
    componentType: "MAIN_DEVICE",
    requestedQuantity: 1,
    deviceCode: payload.deviceCode,
    issueCategory: payload.issueCategory,
    reason: payload.reason,
    deliveryMethod: "SELF_DROPOFF",
    __source: "TECHNICAL_WALK_IN",
    __assignedBranchId: branch.id,
    __assignedBranchName: branch.name,
    __assignedTechId: user.id,
    __receivedCondition: payload.receivedCondition,
    __receivedAccessories: payload.receivedAccessories,
    __intakeNote: payload.intakeNote,
  });
}

export {
  createWalkInRepair,
  listTechnicalCustomerDevices,
  listWalkInCustomerOrders,
  lookupWalkInCustomer,
};

