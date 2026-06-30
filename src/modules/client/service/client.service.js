import * as repo from "@/modules/content-management/repository/content-management.repository.js";
import prisma from "@/config/prisma.js";
import { ROLES } from "@/shared/constants/roles.js";

function pagination(page, limit, total) {
  return {
    total,
    page: Number(page),
    limit: Number(limit),
    totalPages: Math.ceil(total / limit),
  };
}

function toNumber(value) {
  return value == null ? 0 : Number(value);
}

function parseCartItems(value) {
  if (!value) return [];

  try {
    const parsedValue = typeof value === "string" ? JSON.parse(value) : value;
    if (!Array.isArray(parsedValue)) return [];

    return parsedValue
      .map((item) => ({
        productId: Number(item.productId),
        quantity: Math.max(1, Number(item.quantity) || 1),
      }))
      .filter((item) => Number.isInteger(item.productId) && item.productId > 0);
  } catch {
    return [];
  }
}

async function getBranchStockSummary(branchId, items) {
  if (!items.length) return null;

  const stockRows = await prisma.inventory.groupBy({
    by: ["productId"],
    where: {
      warehouse: { branchId: Number(branchId) },
      productId: { in: items.map((item) => item.productId) },
    },
    _sum: { availableQuantity: true },
  });
  const stockByProduct = new Map(
    stockRows.map((row) => [row.productId, row._sum.availableQuantity || 0]),
  );
  const availableQuantity = items.reduce(
    (sum, item) => sum + Math.min(stockByProduct.get(item.productId) || 0, item.quantity),
    0,
  );
  const requestedQuantity = items.reduce((sum, item) => sum + item.quantity, 0);
  const isInStock = items.every((item) => (stockByProduct.get(item.productId) || 0) >= item.quantity);

  return {
    stockStatus: isInStock ? "IN_STOCK" : availableQuantity > 0 ? "LOW_STOCK" : "OUT_OF_STOCK",
    availableQuantity,
    requestedQuantity,
  };
}

async function listProducts(query) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 12);
  const { items, total } = await repo.findProducts({
    ...query,
    includeInactive: false,
    skip: (page - 1) * limit,
    take: limit,
  });

  return { items, pagination: pagination(page, limit, total) };
}

async function listCategories(query) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 50);
  const { items, total } = await repo.findCategories({
    ...query,
    status: "PUBLISHED",
    skip: (page - 1) * limit,
    take: limit,
    sortBy: "sortOrder",
    sortOrder: "asc",
  });

  return { items, pagination: pagination(page, limit, total) };
}

async function listBranches(query = {}) {
  const cartItems = parseCartItems(query.items);
  const branches = await prisma.branch.findMany({
    where: { status: "ACTIVE" },
    select: {
      id: true,
      name: true,
      address: true,
      city: true,
      district: true,
      phone: true,
      email: true,
      openingHours: true,
      mapEmbedUrl: true,
      latitude: true,
      longitude: true,
      storeType: true,
      status: true,
      images: {
        select: {
          imageUrl: true,
          alt: true,
          sortOrder: true,
        },
        orderBy: { sortOrder: "asc" },
      },
    },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });

  return Promise.all(
    branches.map(async (branch) => {
      const primaryImage = branch.images[0] || null;

      return {
        ...branch,
        imageUrl: primaryImage?.imageUrl || null,
        heroImageUrl: primaryImage?.imageUrl || null,
        thumbnailUrl: primaryImage?.imageUrl || null,
        imageAlt: primaryImage?.alt || branch.name,
        latitude: branch.latitude == null ? null : Number(branch.latitude),
        longitude: branch.longitude == null ? null : Number(branch.longitude),
        ...(await getBranchStockSummary(branch.id, cartItems)),
      };
    }),
  );
}

async function assertBranchCanFulfillOrder(tx, branchId, items) {
  for (const item of items) {
    const inventory = await tx.inventory.aggregate({
      where: {
        warehouse: { branchId: Number(branchId) },
        productId: Number(item.productId),
      },
      _sum: { availableQuantity: true },
    });

    if ((inventory._sum.availableQuantity || 0) < Number(item.quantity)) {
      throw {
        status: 400,
        code: "INSUFFICIENT_INVENTORY",
        message: "Chi nhánh đã chọn không còn đủ hàng cho đơn này",
      };
    }
  }
}

async function findServiceStaffRecipients(tx, branchId) {
  const branchScopedStaff = await tx.user.findMany({
    where: {
      status: "ACTIVE",
      role: { name: ROLES.CUSTOMER_SERVICE_STAFF },
      branchStaffs: { some: { branchId: Number(branchId) } },
    },
    select: { id: true },
  });

  if (branchScopedStaff.length) return branchScopedStaff;

  return tx.user.findMany({
    where: {
      status: "ACTIVE",
      role: { name: ROLES.CUSTOMER_SERVICE_STAFF },
    },
    select: { id: true },
  });
}

async function notifyServiceStaffForOnlineOrder(tx, order) {
  const recipients = await findServiceStaffRecipients(tx, order.branchId);
  if (!recipients.length) return;

  await tx.notification.createMany({
    data: recipients.map((recipient) => ({
      userId: recipient.id,
      title: `Đơn online mới #${order.id}`,
      message: [
        `${order.customer?.fullName || order.customer?.email || "Khách hàng"} vừa tạo đơn online`,
        `Chi nhánh: ${order.branch?.name || "Chưa xác định"}`,
        `Tổng tiền: ${new Intl.NumberFormat("vi-VN").format(toNumber(order.totalAmount))} đ`,
      ].join(" • "),
    })),
  });
}

async function createOnlineOrder(customerId, payload) {
  const branch = await prisma.branch.findFirst({
    where: { id: Number(payload.branchId), status: "ACTIVE" },
    select: { id: true },
  });

  if (!branch) {
    throw { status: 404, code: "BRANCH_NOT_FOUND", message: "Branch not found" };
  }

  return prisma.$transaction(async (tx) => {
    const products = await tx.product.findMany({
      where: {
        id: { in: payload.items.map((item) => Number(item.productId)) },
        status: "ACTIVE",
        displayStatus: "ACTIVE",
        deletedAt: null,
      },
      select: { id: true, name: true, sku: true, priceOnline: true },
    });
    const productMap = new Map(products.map((product) => [product.id, product]));

    if (productMap.size !== payload.items.length) {
      throw { status: 400, code: "PRODUCT_NOT_AVAILABLE", message: "Some products are not available" };
    }

    const orderItems = payload.items.map((item) => {
      const product = productMap.get(Number(item.productId));
      return {
        productId: Number(item.productId),
        quantity: Number(item.quantity),
        price: toNumber(product.priceOnline),
      };
    });

    await assertBranchCanFulfillOrder(tx, payload.branchId, orderItems);

    const totalAmount = orderItems.reduce((sum, item) => sum + item.quantity * item.price, 0);
    const shippingAddress = [
      payload.shipping.name,
      payload.shipping.phone,
      payload.shipping.email,
      payload.shipping.address,
    ].filter(Boolean).join(" | ");

    const order = await tx.order.create({
      data: {
        customerId: Number(customerId),
        branchId: Number(payload.branchId),
        shippingAddress,
        paymentMethod: "COD",
        status: "PENDING_CONFIRMATION",
        totalAmount,
        note: payload.note || null,
        items: { create: orderItems },
        payments: {
          create: {
            method: "COD",
            amount: totalAmount,
            status: "PENDING",
          },
        },
      },
      select: {
        id: true,
        branchId: true,
        status: true,
        paymentMethod: true,
        totalAmount: true,
        shippingAddress: true,
        note: true,
        createdAt: true,
        branch: { select: { id: true, name: true } },
        customer: { select: { id: true, fullName: true, email: true } },
        items: { select: { id: true, quantity: true, price: true, product: { select: { id: true, name: true, sku: true } } } },
        payments: { select: { id: true, method: true, amount: true, status: true } },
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
      items: order.items.map((item) => ({ ...item, price: toNumber(item.price) })),
      payments: order.payments.map((payment) => ({ ...payment, amount: toNumber(payment.amount) })),
    };
  });
}

async function getOnlineOrder(customerId, orderId) {
  const order = await prisma.order.findFirst({
    where: {
      id: Number(orderId),
      customerId: Number(customerId),
    },
    select: {
      id: true,
      status: true,
      paymentMethod: true,
      totalAmount: true,
      shippingAddress: true,
      createdAt: true,
      branch: { select: { id: true, name: true } },
      payments: { select: { id: true, method: true, amount: true, status: true } },
      items: {
        select: {
          id: true,
          quantity: true,
          price: true,
          product: { select: { id: true, name: true, sku: true } },
        },
      },
    },
  });

  if (!order) {
    throw { status: 404, code: "ORDER_NOT_FOUND", message: "Order not found" };
  }

  return {
    ...order,
    totalAmount: toNumber(order.totalAmount),
    items: order.items.map((item) => ({ ...item, price: toNumber(item.price) })),
    payments: order.payments.map((payment) => ({ ...payment, amount: toNumber(payment.amount) })),
  };
}

async function listNotifications(customerId, query = {}) {
  const limit = Math.min(50, Math.max(1, Number(query.limit || 20)));

  return prisma.notification.findMany({
    where: {
      userId: Number(customerId),
      ...(query.unreadOnly === true || query.unreadOnly === "true" ? { isRead: false } : {}),
    },
    select: {
      id: true,
      title: true,
      message: true,
      isRead: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
    take: limit,
  });
}

async function markNotificationRead(customerId, id) {
  const notification = await prisma.notification.findFirst({
    where: {
      id: Number(id),
      userId: Number(customerId),
    },
    select: { id: true },
  });

  if (!notification) {
    throw { status: 404, code: "NOTIFICATION_NOT_FOUND", message: "Notification not found" };
  }

  return prisma.notification.update({
    where: { id: notification.id },
    data: { isRead: true },
    select: {
      id: true,
      title: true,
      message: true,
      isRead: true,
      createdAt: true,
    },
  });
}

async function createCustomerTicket(customerId, payload) {
  return prisma.$transaction(async (tx) => {
    let branchId = payload.branchId ? Number(payload.branchId) : null;

    if (payload.orderId) {
      const order = await tx.order.findFirst({
        where: {
          id: Number(payload.orderId),
          customerId: Number(customerId),
        },
        select: { id: true, branchId: true },
      });

      if (!order) {
        throw { status: 404, code: "ORDER_NOT_FOUND", message: "Order not found" };
      }
      branchId = order.branchId;
    }

    const ticket = await tx.customerTicket.create({
      data: {
        customerId: Number(customerId),
        branchId,
        orderId: payload.orderId ? Number(payload.orderId) : null,
        productId: payload.productId ? Number(payload.productId) : null,
        type: payload.type,
        subject: payload.subject,
        message: payload.message,
      },
      select: {
        id: true,
        type: true,
        status: true,
        subject: true,
        message: true,
        createdAt: true,
        branch: { select: { id: true, name: true } },
        customer: { select: { id: true, fullName: true, email: true } },
        product: { select: { id: true, name: true, sku: true } },
      },
    });

    const recipients = await findServiceStaffRecipients(tx, branchId);
    if (recipients.length) {
      await tx.notification.createMany({
        data: recipients.map((recipient) => ({
          userId: recipient.id,
          title: `Customer ticket #${ticket.id}`,
          message: `${ticket.customer?.fullName || ticket.customer?.email || "Customer"} sent ${ticket.type}: ${ticket.subject}`,
        })),
      });
    }

    return ticket;
  });
}

async function getCategoryBySlug(slug) {
  const category = await repo.findCategoryBySlug(slug, true);
  if (!category) throw { status: 404, code: "CATEGORY_NOT_FOUND", message: "Category not found" };
  return category;
}

async function getProductBySlug(slug) {
  const product = await repo.findProductBySlug(slug);
  if (!product) throw { status: 404, code: "PRODUCT_NOT_FOUND", message: "Product not found" };
  return product;
}

async function listBanners(query) {
  return repo.findActiveBanners({ pageKey: query.page });
}

async function listVideos(query) {
  return repo.findActiveVideos(query);
}

async function listPageSections(query) {
  const sections = await repo.findPageSections({ ...query, status: "ACTIVE" });
  return sections.map(formatPageSection);
}

async function getPageSection(key) {
  const section = await repo.findPageSectionByKey(key, true);
  if (!section) throw { status: 404, code: "PAGE_SECTION_NOT_FOUND", message: "Page section not found" };
  return formatPageSection(section);
}

function formatPageSection(section) {
  const mediaByRole = Object.fromEntries(section.media.map((item) => [item.role, item]));
  return {
    id: section.id,
    key: `${section.page.key}.${section.sectionKey}`,
    pageKey: section.page.key,
    sectionKey: section.sectionKey,
    title: section.title,
    subtitle: section.subtitle,
    description: section.description,
    ctaLabel: section.ctaLabel,
    ctaHref: section.ctaHref,
    imageUrl: mediaByRole.image?.url || null,
    videoUrl: mediaByRole.video?.url || null,
    posterUrl: mediaByRole.video?.posterUrl || null,
    sortOrder: section.sortOrder,
    items: section.items.filter((item) => item.isActive),
    media: section.media,
  };
}

export {
  listCategories,
  listBranches,
  createOnlineOrder,
  getOnlineOrder,
  listNotifications,
  markNotificationRead,
  createCustomerTicket,
  getCategoryBySlug,
  listProducts,
  getProductBySlug,
  listBanners,
  listVideos,
  listPageSections,
  getPageSection,
};
