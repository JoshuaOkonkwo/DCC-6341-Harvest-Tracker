// Keep a small positive harvest visible after conversion to kg instead of rounding it to zero.
export function formatHarvestQuantity(quantity: number) {
  return quantity.toLocaleString(
    undefined,
    quantity > 0 && quantity < 0.01
      ? { maximumSignificantDigits: 2 }
      : { maximumFractionDigits: 2 },
  );
}
