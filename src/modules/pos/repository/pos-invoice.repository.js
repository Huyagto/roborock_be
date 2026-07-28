import prisma from "@/config/prisma.js";
import { normalizePosOrder } from "@/modules/pos/repository/pos.normalizers.js";

async function getPosOrderInvoice({ branchIds, id }) {
  const invoice = await prisma.posOrder.findFirst({
    where: {
      id: Number(id),
      ...(branchIds ? { branchId: { in: branchIds } } : {}),
    },
    select: {
      id: true,
      totalAmount: true,
      paymentMethod: true,
      status: true,
      note: true,
      createdAt: true,
      branch: {
        select: {
          id: true,
          name: true,
          address: true,
          city: true,
          district: true,
          phone: true,
          email: true,
        },
      },
      staff: {
        select: {
          id: true,
          fullName: true,
          email: true,
        },
      },
      items: {
        select: {
          id: true,
          quantity: true,
          price: true,
          product: {
            select: {
              id: true,
              name: true,
              sku: true,
            },
          },
        },
      },
      payments: {
        select: {
          id: true,
          method: true,
          amount: true,
          status: true,
          transactionCode: true,
          paidAt: true,
        },
      },
    },
  });

  return normalizePosOrder(invoice);
}

export { getPosOrderInvoice };
