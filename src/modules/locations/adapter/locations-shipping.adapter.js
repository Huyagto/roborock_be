import { resolveAdministrativeAddressToGhn } from "@/modules/shipping/service/admin-address-mapper.service.js";
import { calculateFee as calculateGhnFee } from "@/modules/shipping/service/ghn.service.js";
import { getGhnShopId } from "@/modules/shipping/service/shipping.service.js";
import { estimateShippingFee } from "@/shared/services/shipping.service.js";

const locationsShippingAdapter = Object.freeze({
  calculateGhnFee,
  estimateShippingFee,
  getGhnShopId,
  resolveAdministrativeAddressToGhn,
});

export { locationsShippingAdapter };
