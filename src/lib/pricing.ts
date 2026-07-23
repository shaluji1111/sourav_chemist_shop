export type PriceInput = {
  purchasedQuantity: number;
  freeQuantity?: number;
  billRate: number;
  discountPercent?: number;
  gstPercent?: number;
};

export type PriceResult = {
  baseTotal: number;
  discountAmount: number;
  gstAmount: number;
  finalLineTotal: number;
  effectiveCost: number;
};

const money = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

export function calculatePurchasePrice(input: PriceInput): PriceResult {
  const purchasedQuantity = Math.max(0, Number(input.purchasedQuantity) || 0);
  const freeQuantity = Math.max(0, Number(input.freeQuantity) || 0);
  const billRate = Math.max(0, Number(input.billRate) || 0);
  const discountPercent = Math.max(0, Number(input.discountPercent) || 0);
  const gstPercent = Math.max(0, Number(input.gstPercent) || 0);

  const baseTotal = purchasedQuantity * billRate;
  const discountAmount = baseTotal * (discountPercent / 100);
  const discountedTotal = baseTotal - discountAmount;
  const gstAmount = discountedTotal * (gstPercent / 100);
  const finalLineTotal = discountedTotal + gstAmount;
  const receivedQuantity = purchasedQuantity + freeQuantity;

  return {
    baseTotal: money(baseTotal),
    discountAmount: money(discountAmount),
    gstAmount: money(gstAmount),
    finalLineTotal: money(finalLineTotal),
    effectiveCost: receivedQuantity > 0 ? money(finalLineTotal / receivedQuantity) : 0,
  };
}

export function normalizeSearch(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export function formatCurrency(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value));
}

export function formatQuantity(value: number | null | undefined): string {
  if (value === null || value === undefined) return "0";
  return Number.isInteger(Number(value)) ? String(Number(value)) : Number(value).toFixed(2);
}
