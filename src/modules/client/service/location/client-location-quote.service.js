import prisma from "@/config/prisma.js";
import { remember } from "@/shared/cache/memory-cache.js";
import { estimateShippingFee } from "@/shared/services/shipping.service.js";
import { calculateFee as calculateGhnFee } from "@/modules/shipping/service/ghn.service.js";
import { getGhnShopId } from "@/modules/shipping/service/shipping.service.js";
import { resolveAdministrativeAddressToGhn } from "@/modules/shipping/service/admin-address-mapper.service.js";
import {
  parseCartItems,
  sortBranchesForCustomer,
  toCoordinate,
} from "./client-location-geo.service.js";
import { loadActiveBranchesWithStock } from "./client-location-branch.service.js";

async function listBranches(query = {}) {
  const cacheKey = `client:branches:${JSON.stringify({
    items: query.items || "",
    address: query.address || "",
    latitude: query.latitude || "",
    longitude: query.longitude || "",
    provinceId: query.provinceId || "",
    provinceName: query.provinceName || "",
    districtId: query.districtId || "",
    wardCode: query.wardCode || "",
    districtName: query.districtName || "",
    wardName: query.wardName || "",
  })}`;

  const computeBranches = async () => {
      const cartItems = parseCartItems(query.items);
      const branches = await loadActiveBranchesWithStock(cartItems);
      const districtId = Number(query.districtId);
      const wardCode = String(query.wardCode || "").trim();
      const mappedAddress =
        Number.isInteger(districtId) && districtId > 0 && wardCode
          ? { toDistrictId: districtId, toWardCode: wardCode }
          : await resolveAdministrativeAddressToGhn({
              provinceCode: query.provinceId,
              provinceName: query.provinceName,
              wardCode,
              wardName: query.wardName,
            }).catch(() => null);
      const sortedBranches = sortBranchesForCustomer(branches, {
        address: query.address,
        districtName: query.districtName || mappedAddress?.ghnDistrictName,
        wardName: query.wardName || mappedAddress?.ghnWardName,
        latitude: toCoordinate(query.latitude),
        longitude: toCoordinate(query.longitude),
      });
      const productIds = [...new Set(cartItems.map((item) => item.productId))];
      const products = productIds.length
        ? await prisma.product.findMany({
            where: { id: { in: productIds } },
            select: { id: true, weight: true, priceOnline: true },
          })
        : [];
      const productsById = new Map(
        products.map((product) => [Number(product.id), product]),
      );
      const calculatedWeight = cartItems.reduce((total, item) => {
        const weight = Number(productsById.get(item.productId)?.weight || 0);
        return total + (Number.isFinite(weight) ? weight * item.quantity : 0);
      }, 0);
      const insuranceValue = cartItems.reduce((total, item) => {
        const price = Number(
          productsById.get(item.productId)?.priceOnline || 0,
        );
        return total + (Number.isFinite(price) ? price * item.quantity : 0);
      }, 0);
      const parcel = {
        serviceTypeId: 2,
        weight: calculatedWeight > 0 ? Math.ceil(calculatedWeight) : 3000,
        length: 30,
        width: 30,
        height: 30,
        insuranceValue: Math.max(0, Math.round(insuranceValue)),
      };

      return Promise.all(
        sortedBranches.map(async (branch, index) => {
          const localFee = estimateShippingFee({
            branch,
            destination: { address: query.address },
          });
          const isRecommended = index === 0;
          const isGhnCandidate =
            isRecommended || branch.stockStatus === "IN_STOCK";

          if (!isGhnCandidate) {
            return { ...branch, isRecommended, estimatedShippingFee: localFee };
          }

          if (!mappedAddress) {
            console.warn("GHN fee failed, fallback to local estimate", {
              address: query.address || "",
              branchName: branch.name,
              branchEmail: branch.email,
              mappedDistrict: null,
              mappedWard: null,
              reason: "Checkout address could not be mapped to GHN",
            });
            return { ...branch, isRecommended, estimatedShippingFee: localFee };
          }

          let shopId = null;
          try {
            shopId = getGhnShopId(branch);
            const result = await calculateGhnFee(shopId, {
              ...mappedAddress,
              ...parcel,
            });
            return {
              ...branch,
              isRecommended,
              estimatedShippingFee: Number(result.fee),
            };
          } catch (error) {
            console.warn("GHN fee failed, fallback to local estimate", {
              address: query.address || "",
              branchName: branch.name,
              branchEmail: branch.email,
              shopId,
              mappedDistrict: mappedAddress?.toDistrictId || null,
              mappedWard: mappedAddress?.toWardCode || null,
              reason: error?.message || String(error),
            });
            return { ...branch, isRecommended, estimatedShippingFee: localFee };
          }
        }),
      );
  };

  if (process.env.NODE_ENV !== "production") {
    return computeBranches();
  }

  return remember(cacheKey, computeBranches, 30_000);
}

export { listBranches };
