import prisma from "@/config/prisma.js";

async function listProductImages(productId) {
  return prisma.productImage.findMany({
    where: { productId: Number(productId), deletedAt: null },
    orderBy: [{ isPrimary: "desc" }, { sortOrder: "asc" }],
  });
}

async function createProductImage(productId, data) {
  return prisma.$transaction(async (tx) => {
    if (data.isPrimary) {
      await tx.productImage.updateMany({
        where: { productId: Number(productId), deletedAt: null },
        data: { isPrimary: false, role: "GALLERY" },
      });
    }

    const image = await tx.productImage.create({
      data: {
        ...data,
        role: data.isPrimary ? "THUMBNAIL" : "GALLERY",
        productId: Number(productId),
      },
    });
    if (data.isPrimary) {
      await tx.product.update({
        where: { id: Number(productId) },
        data: { thumbnail: image.imageUrl },
      });
    }
    return image;
  });
}

async function findProductByIdIncludingDeleted(id) {
  return prisma.product.findUnique({
    where: { id: Number(id) },
    include: productInclude,
  });
}

async function findProductImageById(imageId) {
  return prisma.productImage.findFirst({
    where: { id: Number(imageId), deletedAt: null },
  });
}

async function updateProductImage(imageId, data) {
  return prisma.$transaction(async (tx) => {
    const image = await tx.productImage.findFirst({
      where: { id: Number(imageId), deletedAt: null },
    });
    if (!image) return null;

    if (data.isPrimary) {
      await tx.productImage.updateMany({
        where: { productId: image.productId, deletedAt: null },
        data: { isPrimary: false, role: "GALLERY" },
      });
    }

    const updatedImage = await tx.productImage.update({
      where: { id: Number(imageId) },
      data: {
        ...data,
        ...(data.isPrimary !== undefined ? { role: data.isPrimary ? "THUMBNAIL" : "GALLERY" } : {}),
      },
    });
    if (data.isPrimary) {
      await tx.product.update({
        where: { id: image.productId },
        data: { thumbnail: updatedImage.imageUrl },
      });
    }
    return updatedImage;
  });
}

async function softDeleteProductImage(imageId) {
  return prisma.$transaction(async (tx) => {
    const image = await tx.productImage.findFirst({
      where: { id: Number(imageId), deletedAt: null },
    });
    if (!image) return null;
    const deletedImage = await tx.productImage.update({
      where: { id: Number(imageId) },
      data: {
        deletedAt: new Date(),
        isPrimary: false,
        role: "GALLERY",
      },
    });
    if (image.isPrimary) {
      const replacement = await tx.productImage.findFirst({
        where: { productId: image.productId, deletedAt: null },
        orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
      });
      if (replacement) {
        await tx.productImage.update({
          where: { id: replacement.id },
          data: { isPrimary: true, role: "THUMBNAIL" },
        });
      }
      await tx.product.update({
        where: { id: image.productId },
        data: { thumbnail: replacement?.imageUrl || null },
      });
    }
    return deletedImage;
  });
}

async function setPrimaryProductImage(imageId) {
  return prisma.$transaction(async (tx) => {
    const image = await tx.productImage.findFirst({
      where: { id: Number(imageId), deletedAt: null },
    });
    if (!image) return null;

    await tx.productImage.updateMany({
      where: { productId: image.productId, deletedAt: null },
      data: { isPrimary: false, role: "GALLERY" },
    });

    const primaryImage = await tx.productImage.update({
      where: { id: Number(imageId) },
      data: { isPrimary: true, role: "THUMBNAIL" },
    });
    await tx.product.update({
      where: { id: image.productId },
      data: { thumbnail: primaryImage.imageUrl },
    });
    return primaryImage;
  });
}

export {
  createProductImage,
  findProductByIdIncludingDeleted,
  findProductImageById,
  listProductImages,
  setPrimaryProductImage,
  softDeleteProductImage,
  updateProductImage,
};
