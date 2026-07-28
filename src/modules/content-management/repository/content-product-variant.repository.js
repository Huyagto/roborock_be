import prisma from "@/config/prisma.js";

async function listProductVariants(productId) {
  return prisma.productVariant.findMany({
    where: { productId: Number(productId) },
    orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
  });
}

async function findProductVariantById(variantId) {
  return prisma.productVariant.findUnique({
    where: { id: Number(variantId) },
  });
}

async function findProductVariantSkuOwner(sku) {
  return prisma.productVariant.findFirst({
    where: { sku },
  });
}

async function createProductVariant(productId, data) {
  return prisma.productVariant.create({
    data: {
      ...data,
      productId: Number(productId),
    },
  });
}

async function updateProductVariant(variantId, data) {
  return prisma.productVariant.update({
    where: { id: Number(variantId) },
    data,
  });
}

async function deleteProductVariant(variantId) {
  return prisma.productVariant.delete({
    where: { id: Number(variantId) },
  });
}

export {
  createProductVariant,
  deleteProductVariant,
  findProductVariantById,
  findProductVariantSkuOwner,
  listProductVariants,
  updateProductVariant,
};
