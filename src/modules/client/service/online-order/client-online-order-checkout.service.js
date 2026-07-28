import prisma from "@/config/prisma.js";
import { estimateShippingFee } from "@/shared/services/shipping.service.js";
import { calculateFee as calculateGhnFee } from "@/modules/shipping/service/ghn.service.js";
import { getGhnShopId } from "@/modules/shipping/service/shipping.service.js";
import { resolveAdministrativeAddressToGhn } from "@/modules/shipping/service/admin-address-mapper.service.js";
import { resolveNearestBranchForOrder } from "@/modules/client/service/client-location.service.js";
import { toNumber } from "@/modules/client/service/client-service.helpers.js";
import { notifyServiceStaffForOnlineOrder } from "../client-service-staff.service.js";

function generateOrderCode(id, createdAt = new Date()) {
  const baseDate = createdAt instanceof Date ? createdAt : new Date(createdAt);
  const datePart = [
    baseDate.getFullYear(),
    String(baseDate.getMonth() + 1).padStart(2, "0"),
    String(baseDate.getDate()).padStart(2, "0"),
  ].join("");
  const raw = `${id}-${baseDate.toISOString()}`;
  let hash = 0;
  for (let index = 0; index < raw.length; index += 1) {
    hash = (hash * 33 + raw.charCodeAt(index)) % 2176782336;
  }
  const suffix = hash.toString(36).toUpperCase().padStart(6, "0").slice(-6);
  return `RBV-${datePart}-${suffix}`;
}

async function createOnlineOrder(customerId, payload) {
  const products = await prisma.product.findMany({
    where: {
      id: { in: payload.items.map((item) => Number(item.productId)) },
      status: "ACTIVE",
      displayStatus: "ACTIVE",
      deletedAt: null,
    },
    select: {
      id: true,
      name: true,
      sku: true,
      priceOnline: true,
      weight: true,
    },
  });
  const productMap = new Map(
    products.map((product) => [product.id, product]),
  );

  if (productMap.size !== payload.items.length) {
    throw {
      status: 400,
      code: "PRODUCT_NOT_AVAILABLE",
      message: "Some products are not available",
    };
  }

  const orderItems = payload.items.map((item) => {
    const product = productMap.get(Number(item.productId));
    return {
      productId: Number(item.productId),
      quantity: Number(item.quantity),
      price: toNumber(product.priceOnline),
    };
  });

  const selectedBranch = await resolveNearestBranchForOrder({
    items: orderItems,
    shipping: payload.shipping,
    db: prisma,
  });

  const subtotal = orderItems.reduce(
    (sum, item) => sum + item.quantity * item.price,
    0,
  );
  let shippingFee = estimateShippingFee({
    branch: selectedBranch,
    destination: payload.shipping,
  });
  const resolvedShippingAddress =
    payload.shipping.districtId && payload.shipping.wardCode
      ? {
          toDistrictId: payload.shipping.districtId,
          toWardCode: payload.shipping.wardCode,
        }
      : await resolveAdministrativeAddressToGhn({
          provinceCode: payload.shipping.provinceId,
          provinceName: payload.shipping.provinceName,
          wardCode: payload.shipping.wardCode,
          wardName: payload.shipping.wardName,
        }).catch(() => null);

  if (resolvedShippingAddress) {
    try {
      const weight = orderItems.reduce((sum, item) => {
        const productWeight = Number(
          productMap.get(item.productId)?.weight || 0,
        );
        return (
          sum +
          (Number.isFinite(productWeight) ? productWeight * item.quantity : 0)
        );
      }, 0);
      const feeResult = await calculateGhnFee(getGhnShopId(selectedBranch), {
        ...resolvedShippingAddress,
        serviceTypeId: 2,
        insuranceValue: Math.max(0, Math.round(subtotal)),
        weight: weight > 0 ? Math.ceil(weight) : 3000,
        length: 30,
        width: 30,
        height: 30,
      });
      shippingFee = Number(feeResult.fee);
    } catch (error) {
      console.warn("GHN order fee failed, fallback to local estimate", {
        branchEmail: selectedBranch.email,
        reason: error?.message || String(error),
      });
    }
  }

  const totalAmount = subtotal + shippingFee;
  const shippingAddress = [
    payload.shipping.name,
    payload.shipping.phone,
    payload.shipping.email,
    payload.shipping.address,
  ]
    .filter(Boolean)
    .join(" | ");

  return prisma.$transaction(async (tx) => {

    const temporaryOrderCode = `TMP-${customerId}-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    const createdOrder = await tx.order.create({
      data: {
        customerId: Number(customerId),
        code: temporaryOrderCode,
        branchId: Number(selectedBranch.id),
        shippingAddress,
        paymentMethod: payload.paymentMethod,
        status: "PENDING_CONFIRMATION",
        totalAmount,
        shippingFee,
        note: payload.note || null,
        items: { create: orderItems },
        ...(payload.paymentMethod === "COD"
          ? {
              payments: {
                create: { method: "COD", amount: totalAmount, status: "PENDING" },
              },
            }
          : {}),
      },
      select: { id: true, createdAt: true },
    });
    const orderCode = generateOrderCode(
      createdOrder.id,
      createdOrder.createdAt,
    );

    const order = await tx.order.update({
      where: { id: createdOrder.id },
      data: { code: orderCode },
      select: {
        id: true,
        code: true,
        branchId: true,
        status: true,
        paymentMethod: true,
        totalAmount: true,
        shippingFee: true,
        shippingProvider: true,
        shippingOrderCode: true,
        trackingUrl: true,
        shippingAddress: true,
        note: true,
        createdAt: true,
        branch: { select: { id: true, name: true } },
        customer: { select: { id: true, fullName: true, email: true } },
        items: {
          select: {
            id: true,
            quantity: true,
            price: true,
            product: { select: { id: true, name: true, sku: true } },
          },
        },
        payments: {
          select: { id: true, method: true, amount: true, status: true },
        },
      },
    });

    await tx.orderStatusHistory.create({
      data: {
        orderId: order.id,
        oldStatus: null,
        newStatus: "PENDING_CONFIRMATION",
        changedBy: Number(customerId),
      },
    });

    await notifyServiceStaffForOnlineOrder(tx, order);

    return {
      ...order,
      totalAmount: toNumber(order.totalAmount),
      shippingFee: toNumber(order.shippingFee),
      items: order.items.map((item) => ({
        ...item,
        price: toNumber(item.price),
      })),
      payments: order.payments.map((payment) => ({
        ...payment,
        amount: toNumber(payment.amount),
      })),
    };
  }, { timeout: 15000, maxWait: 10000 });
}

export { createOnlineOrder };
