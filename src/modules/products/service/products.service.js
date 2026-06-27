import * as repo from "@/modules/products/repository/products.repository.js";
import { uploadImage, deleteImage } from "@/config/cloudinary.js";

const PRODUCT_SCALAR_FIELDS = [
  "categoryId",
  "name",
  "slug",
  "sku",
  "brand",
  "badge",
  "shortDescription",
  "description",
  "features",
  "specifications",
  "priceOnline",
  "pricePos",
  "weight",
  "warrantyMonths",
  "thumbnail",
  "metaTitle",
  "metaDescription",
  "isFeatured",
  "sortOrder",
  "status",
];

function pickProductData(input) {
  return PRODUCT_SCALAR_FIELDS.reduce((data, field) => {
    if (input[field] !== undefined) {
      data[field] = input[field];
    }
    return data;
  }, {});
}

function pagination(page, limit, total) {
  return {
    total,
    page: Number(page),
    limit: Number(limit),
    totalPages: Math.ceil(total / limit),
  };
}

async function assertCategoryExists(categoryId) {
  if (!categoryId) return;
  const category = await repo.findCategoryById(categoryId);
  if (!category) {
    throw { status: 404, message: "Category not found" };
  }
}

async function assertUniqueProduct({ slug, sku }, currentId = null) {
  if (slug) {
    const owner = await repo.findSlugOwner(slug);
    if (owner && owner.id !== Number(currentId)) {
      throw { status: 409, message: "Product slug already exists" };
    }
  }

  if (sku) {
    const owner = await repo.findBySku(sku);
    if (owner && owner.id !== Number(currentId)) {
      throw { status: 409, message: "Product SKU already exists" };
    }
  }
}

async function filesToImages(files = [], startOrder = 0) {
  const images = [];

  for (let index = 0; index < files.length; index += 1) {
    const file = files[index];
    const imageUrl = await uploadImage(file.buffer, "roborock/products");
    images.push({
      imageUrl,
      alt: file.originalname,
      mimeType: file.mimetype,
      sizeBytes: file.size,
      sortOrder: startOrder + index,
    });
  }

  return images;
}

async function applyUploadedThumbnail(data, file) {
  if (!file) return data;

  return {
    ...data,
    thumbnail: await uploadImage(file.buffer, "roborock/products"),
  };
}

async function getProducts(query) {
  const page = Number(query.page || 1);
  const limit = Number(query.limit || 12);
  const skip = (page - 1) * limit;

  const { items, total } = await repo.findAll({
    ...query,
    skip,
    take: limit,
  });

  return {
    items,
    pagination: pagination(page, limit, total),
  };
}

async function getFeaturedProducts({ limit = 8 } = {}) {
  return repo.findFeatured(limit);
}

async function getProductById(id) {
  const product = await repo.findById(id);
  if (!product) {
    throw { status: 404, message: "Product not found" };
  }
  return product;
}

async function getProductBySlug(slug) {
  const product = await repo.findBySlug(slug);
  if (!product) {
    throw { status: 404, message: "Product not found" };
  }
  return product;
}

async function createProduct(input, files = {}) {
  await assertCategoryExists(input.categoryId);
  await assertUniqueProduct(input);

  const productData = await applyUploadedThumbnail(
    pickProductData(input),
    files.thumbnail?.[0],
  );
  const uploadedImages = await filesToImages(files.images || [], input.images?.length || 0);
  const images = [...(input.images || []), ...uploadedImages];

  return repo.create({
    ...productData,
    images: images.length ? { create: images } : undefined,
    variants: input.variants?.length ? { create: input.variants } : undefined,
  });
}

async function updateProduct(id, input, files = {}) {
  await getProductById(id);
  await assertCategoryExists(input.categoryId);
  await assertUniqueProduct(input, id);

  const productData = await applyUploadedThumbnail(
    pickProductData(input),
    files.thumbnail?.[0],
  );
  const product = await repo.update(id, productData);
  const uploadedImages = await filesToImages(files.images || [], product.images.length);
  const images = [...(input.images || []), ...uploadedImages];

  if (images.length) {
    await repo.createImages(id, images);
    return getProductById(id);
  }

  return product;
}

async function deleteProduct(id) {
  await getProductById(id);
  return repo.softDelete(id);
}

async function addProductImages(productId, imagesInput = [], files = []) {
  const product = await getProductById(productId);
  const uploadedImages = await filesToImages(files, product.images.length + imagesInput.length);
  const images = [...imagesInput, ...uploadedImages];

  return repo.createImages(productId, images);
}

async function deleteProductImage(productId, imageId) {
  const image = await repo.findImage(productId, imageId);
  if (!image) {
    throw { status: 404, message: "Product image not found" };
  }

  if (image.imageUrl.includes("res.cloudinary.com")) {
    await deleteImage(image.imageUrl);
  }

  return repo.deleteImage(productId, imageId);
}

async function reorderProductImages(productId, images) {
  await getProductById(productId);
  return repo.reorderImages(productId, images);
}

async function createProductVariant(productId, input) {
  await getProductById(productId);
  return repo.createVariant(productId, input);
}

async function updateProductVariant(productId, variantId, input) {
  await getProductById(productId);
  const variant = await repo.updateVariant(productId, variantId, input);
  if (!variant) {
    throw { status: 404, message: "Product variant not found" };
  }
  return variant;
}

async function deleteProductVariant(productId, variantId) {
  await getProductById(productId);
  const result = await repo.deleteVariant(productId, variantId);
  if (!result.count) {
    throw { status: 404, message: "Product variant not found" };
  }
  return true;
}

export {
  getProducts,
  getFeaturedProducts,
  getProductById,
  getProductBySlug,
  createProduct,
  updateProduct,
  deleteProduct,
  addProductImages,
  deleteProductImage,
  reorderProductImages,
  createProductVariant,
  updateProductVariant,
  deleteProductVariant,
};
