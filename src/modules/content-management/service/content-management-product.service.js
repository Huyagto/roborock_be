import * as repo from "@/modules/content-management/repository/content-management.repository.js";
import { uploadImage } from "@/config/cloudinary.js";
import prisma from "@/config/prisma.js";
import { notifyRole } from "@/modules/workbench/repository/workbench-shared.repository.js";
import { ROLES } from "@/shared/constants/roles.js";
import { publishToRole } from "@/shared/realtime/event-bus.js";
import { pagination } from "@/shared/utils/pagination.js";

import {
  pick,
  PRODUCT_FIELDS,
  publishContentEvent,
  recordContentAudit,
  skuFromSlug,
} from "./content-management.shared.js";
import {
  assertCategory,
  assertUniqueProduct,
  assertUniqueVariantSku,
} from "./content-management-validation.service.js";

async function createProductForActiveBranches(data) {
  return prisma.$transaction(async (tx) => {
    const product = await repo.createProduct(data, tx);
    const warehouses = await tx.warehouse.findMany({
      where: { branch: { status: "ACTIVE" } },
      select: { id: true, branchId: true, branch: { select: { name: true } } },
    });

    if (warehouses.length) {
      await tx.inventory.createMany({
        data: warehouses.map((warehouse) => ({
          warehouseId: warehouse.id,
          productId: product.id,
          availableQuantity: 0,
        })),
        skipDuplicates: true,
      });
    }

    const branches = [...new Map(
      warehouses.map((warehouse) => [warehouse.branchId, warehouse.branch]),
    ).entries()];

    for (const [branchId, branch] of branches) {
      const notification = {
        branchId,
        entityType: "PRODUCT",
        entityId: product.id,
        title: "Sản phẩm mới cần lập kế hoạch nhập",
        message: `${product.name} (${product.sku}) đã được thêm vào danh mục của ${branch.name}`,
        metadata: { productId: product.id, productSku: product.sku, branchId },
      };

      await notifyRole(tx, {
        ...notification,
        roleName: ROLES.WAREHOUSE_STAFF,
        actionUrl: "/staff/warehouse-staff?section=transferCreate",
      });
      await notifyRole(tx, {
        ...notification,
        roleName: ROLES.STORE_SUPERVISOR,
        actionUrl: "/admin/supervisor?section=inventory",
      });
    }

    return product;
  });
}

async function listProducts(query) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 12);
  const { items, total } = await repo.findProducts({
    ...query,
    skip: (page - 1) * limit,
    take: limit,
  });

  return { items, pagination: pagination(page, limit, total) };
}

async function getProduct(id) {
  const product = await repo.findProductById(id);
  if (!product) throw { status: 404, code: "PRODUCT_NOT_FOUND", message: "Product not found" };
  return product;
}

async function createProduct(input, actor) {
  await assertCategory(input.categoryId);
  const data = pick(input, PRODUCT_FIELDS);
  data.sku = data.sku || skuFromSlug(data.slug);
  data.pricePos = data.pricePos ?? data.priceOnline;
  data.status = "ACTIVE";

  await assertUniqueProduct(data);
  const product = await createProductForActiveBranches(data);
  await recordContentAudit(actor, "product.create", `Created product ${product.name}`, null, product);
  publishContentEvent("product.updated", { productId: product.id, productSlug: product.slug, action: "create" }, actor);
  publishToRole(ROLES.WAREHOUSE_STAFF, "product.created", { productId: product.id, productSlug: product.slug }, actor);
  publishToRole(ROLES.STORE_SUPERVISOR, "product.created", { productId: product.id, productSlug: product.slug }, actor);
  return product;
}

async function updateProduct(id, input, actor) {
  const currentProduct = await getProduct(id);
  await assertCategory(input.categoryId);
  const data = pick(input, PRODUCT_FIELDS);
  await assertUniqueProduct(data, id);
  const product = await repo.updateProduct(id, data);
  await recordContentAudit(actor, "product.update", `Updated product ${product.name}`, currentProduct, product);
  publishContentEvent("product.updated", { productId: product.id, productSlug: product.slug, action: "update" }, actor);
  return product;
}

async function deleteProduct(id, actor) {
  const currentProduct = await getProduct(id);
  const product = await repo.softDeleteProduct(id);
  await recordContentAudit(actor, "product.delete", `Soft deleted product ${currentProduct.name}`, currentProduct, product);
  publishContentEvent("product.updated", { productId: product.id, productSlug: product.slug, action: "delete" }, actor);
  return product;
}

async function restoreProduct(id, actor) {
  const currentProduct = await repo.findProductByIdIncludingDeleted(id);
  if (!currentProduct) throw { status: 404, code: "PRODUCT_NOT_FOUND", message: "Product not found" };
  const product = await repo.restoreProduct(id);
  await recordContentAudit(actor, "product.restore", `Restored product ${currentProduct.name}`, currentProduct, product);
  publishContentEvent("product.updated", { productId: product.id, productSlug: product.slug, action: "restore" }, actor);
  return product;
}

async function listProductImages(productId) {
  await getProduct(productId);
  return repo.listProductImages(productId);
}

async function createProductImage(productId, input, file, actor) {
  await getProduct(productId);
  if (!file) {
    throw { status: 400, code: "IMAGE_REQUIRED", message: "Product image file is required" };
  }

  const imageUrl = await uploadImage(file.buffer, "roborock/products");
  const image = await repo.createProductImage(productId, {
    imageUrl,
    alt: input.alt ?? file.originalname,
    isPrimary: Boolean(input.isPrimary),
    sortOrder: input.sortOrder ?? 0,
    mimeType: file.mimetype,
    sizeBytes: file.size,
  });
  await recordContentAudit(actor, "product-image.create", `Added image to product ${productId}`, null, image);
  publishContentEvent("product.updated", { productId: Number(productId), imageId: image.id, action: "image.create" }, actor);
  return image;
}

async function updateProductImage(imageId, input, actor) {
  const currentImage = await repo.findProductImageById(imageId);
  const image = await repo.updateProductImage(imageId, input);
  if (!image) {
    throw { status: 404, code: "PRODUCT_IMAGE_NOT_FOUND", message: "Product image not found" };
  }
  await recordContentAudit(actor, "product-image.update", `Updated product image ${image.id}`, currentImage, image);
  publishContentEvent("product.updated", { productId: image.productId, imageId: image.id, action: "image.update" }, actor);
  return image;
}

async function deleteProductImage(imageId, actor) {
  const image = await repo.findProductImageById(imageId);
  if (!image) {
    throw { status: 404, code: "PRODUCT_IMAGE_NOT_FOUND", message: "Product image not found" };
  }
  const deletedImage = await repo.softDeleteProductImage(imageId);
  await recordContentAudit(actor, "product-image.delete", `Deleted product image ${image.id}`, image, deletedImage);
  publishContentEvent("product.updated", { productId: image.productId, imageId: image.id, action: "image.delete" }, actor);
  return deletedImage;
}

async function setPrimaryProductImage(imageId, actor) {
  const currentImage = await repo.findProductImageById(imageId);
  const image = await repo.setPrimaryProductImage(imageId);
  if (!image) {
    throw { status: 404, code: "PRODUCT_IMAGE_NOT_FOUND", message: "Product image not found" };
  }
  await recordContentAudit(actor, "product-image.primary", `Set primary image ${image.id}`, currentImage, image);
  publishContentEvent("product.updated", { productId: image.productId, imageId: image.id, action: "image.primary" }, actor);
  return image;
}

async function listProductVariants(productId) {
  await getProduct(productId);
  return repo.listProductVariants(productId);
}

async function createProductVariant(productId, input, actor, file) {
  await getProduct(productId);
  await assertUniqueVariantSku(input.sku);
  const data = { ...input };
  if (file) data.thumbnail = await uploadImage(file.buffer, "roborock/product-variants");
  const variant = await repo.createProductVariant(productId, data);
  await recordContentAudit(actor, "product-variant.create", `Created variant for product ${productId}`, null, variant);
  publishContentEvent("product.updated", { productId: Number(productId), variantId: variant.id, action: "variant.create" }, actor);
  return variant;
}

async function updateProductVariant(variantId, input, actor, file) {
  const currentVariant = await repo.findProductVariantById(variantId);
  if (!currentVariant) {
    throw { status: 404, code: "PRODUCT_VARIANT_NOT_FOUND", message: "Product variant not found" };
  }
  await assertUniqueVariantSku(input.sku, variantId);
  const data = { ...input };
  if (file) data.thumbnail = await uploadImage(file.buffer, "roborock/product-variants");
  const variant = await repo.updateProductVariant(variantId, data);
  await recordContentAudit(actor, "product-variant.update", `Updated variant ${variant.id}`, currentVariant, variant);
  publishContentEvent("product.updated", { productId: variant.productId, variantId: variant.id, action: "variant.update" }, actor);
  return variant;
}

async function deleteProductVariant(variantId, actor) {
  const currentVariant = await repo.findProductVariantById(variantId);
  if (!currentVariant) {
    throw { status: 404, code: "PRODUCT_VARIANT_NOT_FOUND", message: "Product variant not found" };
  }
  const variant = await repo.deleteProductVariant(variantId);
  await recordContentAudit(actor, "product-variant.delete", `Deleted variant ${variant.id}`, currentVariant, variant);
  publishContentEvent("product.updated", { productId: variant.productId, variantId: variant.id, action: "variant.delete" }, actor);
  return variant;
}

export {
  createProduct,
  createProductImage,
  createProductVariant,
  deleteProduct,
  deleteProductImage,
  deleteProductVariant,
  getProduct,
  listProductImages,
  listProductVariants,
  listProducts,
  restoreProduct,
  setPrimaryProductImage,
  updateProduct,
  updateProductImage,
  updateProductVariant,
};
