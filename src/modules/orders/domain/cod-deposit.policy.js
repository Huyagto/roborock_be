const COD_DEPOSIT_TIERS = Object.freeze({
  lowOrderCeiling: 5_000_000,
  mediumOrderCeiling: 15_000_000,
  lowOrderDeposit: 200_000,
  mediumRate: 0.05,
  highRate: 0.1,
});

function calculateCodDeposit(totalAmount) {
  const total = Math.max(0, Math.round(Number(totalAmount) || 0));
  if (!total) return { depositAmount: 0, codAmountDue: 0 };
  let requestedDeposit;
  if (total < COD_DEPOSIT_TIERS.lowOrderCeiling) {
    requestedDeposit = COD_DEPOSIT_TIERS.lowOrderDeposit;
  } else if (total <= COD_DEPOSIT_TIERS.mediumOrderCeiling) {
    requestedDeposit = Math.round(total * COD_DEPOSIT_TIERS.mediumRate);
  } else {
    requestedDeposit = Math.round(total * COD_DEPOSIT_TIERS.highRate);
  }
  const depositAmount = Math.min(total, requestedDeposit);
  return { depositAmount, codAmountDue: total - depositAmount };
}

export { COD_DEPOSIT_TIERS, calculateCodDeposit };
