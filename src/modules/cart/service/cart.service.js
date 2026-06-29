import * as repo from "@/modules/cart/repository/cart.repository.js";

async function getCart(customerId) {
  const cart = await repo.findOrCreateCart(customerId);

  const totalAmount = cart.items.reduce((sum, item) => {
    return sum + Number(item.product.priceOnline) * item.quantity;
  }, 0);
  return { ...cart, totalAmount };
}

async function addToCart(customerId, { productId, quantity }) {
  const product = await repo.findProductById(productId);

  if (!product || product.deletedAt) {
    throw { status: 404, message: "Sản phẩm không tồn tại" };
  }

  if (product.status !== "ACTIVE") {
    throw { status: 400, message: "Sản phẩm hiện không có sẵn" };
  }

  const cart = await repo.findOrCreateCart(customerId);
  const existing = await repo.findCartItem(cart.id, productId);

  if (existing) {
    await repo.updateItemQuantity(cart.id, productId, existing.quantity + quantity);
  } else {
    await repo.addItem(cart.id, productId, quantity);
  }

  return getCart(customerId);
}

async function updateCartItem(customerId, { productId, quantity }) {
  const cart = await repo.findOrCreateCart(customerId);

  const existing = await repo.findCartItem(cart.id, productId);
  if (!existing) {
    throw { status: 404, message: "Sản phẩm không có trong giỏ hàng" };
  }

  if (quantity <= 0) {
    await repo.removeItem(cart.id, productId);
  } else {
    await repo.updateItemQuantity(cart.id, productId, quantity);
  }

  return getCart(customerId);
}

async function removeFromCart(customerId, productId) {
  const cart = await repo.findOrCreateCart(customerId);

  const existing = await repo.findCartItem(cart.id, productId);
  if (!existing) {
    throw { status: 404, message: "Sản phẩm không có trong giỏ hàng" };
  }

  await repo.removeItem(cart.id, productId);

  return getCart(customerId);
}

async function clearCart(customerId) {
  const cart = await repo.findOrCreateCart(customerId);
  await repo.clearCart(cart.id);

  return getCart(customerId);
}

export {
  getCart,
  addToCart,
  updateCartItem,
  removeFromCart,
  clearCart,
};