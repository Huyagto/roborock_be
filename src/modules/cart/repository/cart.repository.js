import prisma from "@/config/prisma.js";

async function findOrCreateCart(customerId) {
  let cart = await prisma.cart.findFirst({
    where: { customerId: Number(customerId) },
    include: {
      items: {
        include: {
          product: {
            select: {
              id: true,
              name: true,
              sku: true,
              thumbnail: true,
              priceOnline: true,
              status: true,
            },
          },
        },
      },
    },
  });

  if (!cart) {
    cart = await prisma.cart.create({
      data: { customerId: Number(customerId) },
      include: {
        items: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                sku: true,
                thumbnail: true,
                priceOnline: true,
                status: true,
              },
            },
          },
        },
      },
    });
  }

  return cart;
}

async function findCartItem(cartId, productId) {
  return prisma.cartItem.findUnique({
    where: {
      uq_cart_product: {
        cartId: Number(cartId),
        productId: Number(productId),
      },
    },
  });
}

async function addItem(cartId, productId, quantity) {
  return prisma.cartItem.create({
    data: {
      cartId: Number(cartId),
      productId: Number(productId),
      quantity: Number(quantity),
    },
  });
}

async function updateItemQuantity(cartId, productId, quantity) {
  return prisma.cartItem.update({
    where: {
      uq_cart_product: {
        cartId: Number(cartId),
        productId: Number(productId),
      },
    },
    data: { quantity: Number(quantity) },
  });
}

async function removeItem(cartId, productId) {
  return prisma.cartItem.delete({
    where: {
      uq_cart_product: {
        cartId: Number(cartId),
        productId: Number(productId),
      },
    },
  });
}

async function clearCart(cartId) {
  return prisma.cartItem.deleteMany({
    where: { cartId: Number(cartId) },
  });
}

async function findProductById(productId) {
  return prisma.product.findUnique({
    where: { id: Number(productId) },
    select: {
      id: true,
      name: true,
      priceOnline: true,
      status: true,
      deletedAt: true,
    },
  });
}

export {
  findOrCreateCart,
  findCartItem,
  addItem,
  updateItemQuantity,
  removeItem,
  clearCart,
  findProductById,
};