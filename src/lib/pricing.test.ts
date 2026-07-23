import { describe, expect, it } from "vitest";
import { calculatePurchasePrice, normalizeSearch } from "./pricing";

describe("calculatePurchasePrice", () => {
  it("preserves the printed rate while calculating discounted GST total", () => {
    expect(
      calculatePurchasePrice({
        purchasedQuantity: 10,
        freeQuantity: 2,
        billRate: 100,
        discountPercent: 10,
        gstPercent: 12,
      }),
    ).toEqual({
      baseTotal: 1000,
      discountAmount: 100,
      gstAmount: 108,
      finalLineTotal: 1008,
      effectiveCost: 84,
    });
  });

  it("does not divide by zero", () => {
    expect(calculatePurchasePrice({ purchasedQuantity: 0, billRate: 50 }).effectiveCost).toBe(0);
  });
});

describe("normalizeSearch", () => {
  it("normalizes punctuation, accents and spacing", () => {
    expect(normalizeSearch("  Cét-Cip  500mg ")).toBe("cet cip 500mg");
  });
});
