import { resolveAdministrativeAddressToGhn } from "@/modules/shipping/service/admin-address-mapper.service.js";
import { calculateFee as calculateGhnFee } from "@/modules/shipping/service/ghn.service.js";
import { getGhnShopId } from "@/modules/shipping/service/shipping.service.js";
import { estimateShippingFee } from "@/shared/services/shipping.service.js";

async function quoteOrderShipping({
  branch,
  items,
  productsById,
  shipping,
  subtotal,
}) {
  let shippingFee = estimateShippingFee({
    branch,
    destination: shipping,
  });
  const resolvedShippingAddress =
    shipping.districtId && shipping.wardCode
      ? {
          toDistrictId: shipping.districtId,
          toWardCode: shipping.wardCode,
        }
      : await resolveAdministrativeAddressToGhn({
          provinceCode: shipping.provinceId,
          provinceName: shipping.provinceName,
          wardCode: shipping.wardCode,
          wardName: shipping.wardName,
        }).catch(() => null);

  if (!resolvedShippingAddress) return shippingFee;

  try {
    const weight = items.reduce((sum, item) => {
      const productWeight = Number(
        productsById.get(item.productId)?.weight || 0,
      );
      return (
        sum +
        (Number.isFinite(productWeight)
          ? productWeight * item.quantity
          : 0)
      );
    }, 0);
    const feeResult = await calculateGhnFee(getGhnShopId(branch), {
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
      branchEmail: branch.email,
      reason: error?.message || String(error),
    });
  }

  return shippingFee;
}

export { quoteOrderShipping };
