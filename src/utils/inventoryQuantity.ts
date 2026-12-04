// Inventory amounts are decimal quantities, not currency. Keep exact decimal
// arithmetic across subtraction, aggregation and UoM multiplication. Do not
// round actual stock balances to cents (or discard valid converted precision).
function decimalParts(value: number | string) {
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  const [mantissa, exponent = '0'] = String(number).toLowerCase().split('e');
  const [whole, fraction = ''] = mantissa.split('.');
  const scale = fraction.length - Number(exponent);
  return { units: BigInt(whole + fraction), scale };
}
function decimalNumber(units: bigint, scale: number) {
  return Number(`${units}e${-scale}`);
}
export function quantityAdd(...values: (number | string)[]) {
  const parts = values.map(decimalParts);
  const valid = parts.filter((part): part is NonNullable<typeof part> => part !== null);
  if (valid.length !== parts.length) return NaN;
  const scale = Math.max(0, ...valid.map((part) => part.scale));
  return decimalNumber(valid.reduce((sum, part) => sum + part.units * 10n ** BigInt(scale - part.scale), 0n), scale);
}
export function quantitySubtract(value: number | string, ...deductions: (number | string)[]) {
  return quantityAdd(value, ...deductions.map((amount) => -Number(amount)));
}
export function quantityMultiply(left: number | string, right: number | string) {
  const a = decimalParts(left), b = decimalParts(right);
  if (!a || !b) return NaN;
  return decimalNumber(a.units * b.units, a.scale + b.scale);
}

export function receiptBaseQuantity(quantity: number, uom: string, baseUom?: string | null, conversions?: { uom_code: string; factor_to_base: number | string }[]): number {
  const code = uom.trim().toUpperCase();
  if (!code || code === baseUom?.trim().toUpperCase()) return quantity;
  const factor = Number(conversions?.find((row) => row.uom_code.trim().toUpperCase() === code)?.factor_to_base);
  return Number.isFinite(factor) && factor > 0 ? quantityMultiply(quantity, factor) : NaN;
}
