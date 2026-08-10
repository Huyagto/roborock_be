async function settleOrderAllocations(tx, orderId, mode, reason) {
  const allocations = await tx.inventoryAllocation.findMany({ where: { status: "CONFIRMED", orderItem: { orderId: Number(orderId) } } });
  for (const allocation of allocations) {
    const inventoryChanged = await tx.inventory.updateMany({ where: { warehouseId: allocation.warehouseId, productId: allocation.productId, reservedQuantity: { gte: allocation.quantity } }, data: { reservedQuantity: { decrement: allocation.quantity } } });
    const itemChanged = await tx.orderItem.updateMany({ where: { id: allocation.orderItemId, allocatedQuantity: { gte: allocation.quantity } }, data: { allocatedQuantity: { decrement: allocation.quantity } } });
    if (inventoryChanged.count !== 1 || itemChanged.count !== 1) {
      throw { status: 409, code: "INVALID_INVENTORY_RESERVATION", message: "Online order reservation is missing or has already been processed" };
    }
    await tx.inventoryAllocation.update({ where: { id: allocation.id }, data: mode === "CONSUME" ? { status: "CONSUMED", consumedAt: new Date(), releaseReason: reason } : { status: "RELEASED", releasedAt: new Date(), releaseReason: reason } });
  }
}

async function assignSelectedSerials(tx, { branchId, items, orderType, selectedItems }) {
  const selectedByItem = new Map((selectedItems || []).map((entry) => [
    Number(entry.itemId),
    (entry.serialNumbers || []).map((value) => String(value).trim()).filter(Boolean),
  ]));
  const allSerials = [...selectedByItem.values()].flat();
  if (new Set(allSerials).size !== allSerials.length) {
    throw { status: 409, code: "DUPLICATE_DEVICE_CODE", message: "Danh sách xuất kho có mã thiết bị bị trùng." };
  }

  for (const item of items) {
    const serialNumbers = selectedByItem.get(Number(item.id)) || [];
    if (serialNumbers.length !== Number(item.quantity)) {
      throw { status: 400, code: "DEVICE_CODE_COUNT_MISMATCH", message: "Sản phẩm #" + item.productId + " phải có đúng " + item.quantity + " mã thiết bị." };
    }

    const existingSerials = await tx.productSerial.findMany({
      where: { serialNumber: { in: serialNumbers } },
      select: {
        id: true,
        serialNumber: true,
        productId: true,
        orderItemId: true,
        posOrderItemId: true,
        receiptItem: {
          select: {
            receipt: {
              select: {
                status: true,
                warehouse: { select: { branchId: true } },
              },
            },
          },
        },
      },
    });
    const existingByCode = new Map(existingSerials.map((serial) => [serial.serialNumber, serial]));
    for (const serial of existingSerials) {
      const receipt = serial.receiptItem?.receipt;
      const belongsToAnotherBranch = receipt && Number(receipt.warehouse?.branchId) !== Number(branchId);
      if (
        Number(serial.productId) !== Number(item.productId)
        || serial.orderItemId
        || serial.posOrderItemId
        || (receipt && receipt.status !== "POSTED")
        || belongsToAnotherBranch
      ) {
        throw {
          status: 409,
          code: "DEVICE_CODE_NOT_AVAILABLE",
          message: "Mã thiết bị " + serial.serialNumber + " đã được sử dụng hoặc không thuộc sản phẩm/kho hiện tại.",
        };
      }
    }

    const relationData = orderType === "ONLINE" ? { orderItemId: item.id } : { posOrderItemId: item.id };
    const newSerialNumbers = serialNumbers.filter((serialNumber) => !existingByCode.has(serialNumber));
    if (newSerialNumbers.length) {
      await tx.productSerial.createMany({
        data: newSerialNumbers.map((serialNumber) => ({
          serialNumber,
          productId: item.productId,
          ...relationData,
        })),
      });
    }

    if (existingSerials.length) {
      const changed = await tx.productSerial.updateMany({
        where: {
          id: { in: existingSerials.map((entry) => entry.id) },
          orderItemId: null,
          posOrderItemId: null,
        },
        data: relationData,
      });
      if (changed.count !== existingSerials.length) {
        throw { status: 409, code: "DEVICE_CODE_CHANGED", message: "Danh sách mã thiết bị vừa thay đổi. Vui lòng tải lại và nhập lại." };
      }
    }
  }
}
async function releaseOrderAllocationsForBranchChange(tx, orderId, reason) {
  const allocations = await tx.inventoryAllocation.findMany({
    where: {
      orderItem: { orderId: Number(orderId) },
      status: { in: ["PROPOSED", "CONFIRMED"] },
    },
  });
  for (const allocation of allocations) {
    if (allocation.status === "CONFIRMED") {
      const inventoryChanged = await tx.inventory.updateMany({
        where: {
          warehouseId: allocation.warehouseId,
          productId: allocation.productId,
          reservedQuantity: { gte: allocation.quantity },
        },
        data: { reservedQuantity: { decrement: allocation.quantity } },
      });
      if (inventoryChanged.count !== 1) {
        throw { status: 409, code: "INVALID_INVENTORY_RESERVATION", message: "Cannot release the old branch reservation" };
      }
      const itemChanged = await tx.orderItem.updateMany({
        where: { id: allocation.orderItemId, allocatedQuantity: { gte: allocation.quantity } },
        data: { allocatedQuantity: { decrement: allocation.quantity } },
      });
      if (itemChanged.count !== 1) {
        throw { status: 409, code: "INVALID_INVENTORY_ALLOCATION", message: "Cannot release the old branch allocation" };
      }
    } else {
      const itemChanged = await tx.orderItem.updateMany({
        where: { id: allocation.orderItemId, proposedQuantity: { gte: allocation.quantity } },
        data: { proposedQuantity: { decrement: allocation.quantity } },
      });
      if (itemChanged.count !== 1) {
        throw { status: 409, code: "INVALID_INVENTORY_ALLOCATION", message: "Cannot cancel the old branch proposal" };
      }
    }
    await tx.inventoryAllocation.update({
      where: { id: allocation.id },
      data: {
        status: allocation.status === "CONFIRMED" ? "RELEASED" : "CANCELLED",
        releaseReason: reason,
        ...(allocation.status === "CONFIRMED"
          ? { releasedAt: new Date() }
          : { cancelledAt: new Date() }),
      },
    });
  }
}

export { assignSelectedSerials, releaseOrderAllocationsForBranchChange, settleOrderAllocations };
