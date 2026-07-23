import { z } from "zod";

const nonNegative = z.coerce.number().finite().min(0);
const positive = z.coerce.number().finite().positive();
const optionalText = z.string().trim().max(250).default("");

export const purchaseLineSchema = z.object({
  medicineId: z.string().trim().optional().nullable(),
  medicineName: z.string().trim().min(1).max(160),
  company: optionalText,
  category: z.string().trim().min(1).max(60).default("Other"),
  strength: optionalText,
  form: optionalText,
  packDescription: optionalText,
  unitsPerPack: positive.default(1),
  reorderLevel: nonNegative.default(0),
  batchNumber: optionalText,
  expiryDate: z.string().trim().nullable().optional(),
  purchasedQuantity: positive,
  freeQuantity: nonNegative.default(0),
  billRate: nonNegative,
  discountPercent: nonNegative.max(100).default(0),
  gstPercent: nonNegative.max(100).default(0),
  mrp: nonNegative.default(0),
});

export const purchaseSchema = z.object({
  supplier: z.object({
    name: z.string().trim().min(1).max(160),
    phone: z.string().trim().max(40).default(""),
    gstNumber: z.string().trim().max(40).default(""),
  }),
  invoiceNumber: z.string().trim().max(100).default(""),
  billDate: z.string().date(),
  notes: z.string().trim().max(1000).default(""),
  lines: z.array(purchaseLineSchema).min(1).max(100),
});

export const adjustmentSchema = z.object({
  medicineId: z.string().trim().min(1),
  batchId: z.string().trim().optional().nullable(),
  batchNumber: z.string().trim().max(100).default(""),
  expiryDate: z.string().trim().nullable().optional(),
  movementType: z.enum(["sold", "damage", "expiry", "return", "correction"]),
  quantityDelta: z.coerce.number().finite().refine((value) => value !== 0, "Quantity cannot be zero."),
  reason: z.string().trim().min(3).max(500),
});

export const legacyRowSchema = z.object({
  Name: z.string().trim().min(1),
  Company: z.string().trim().default(""),
  Category: z.string().trim().default("Other"),
  "Tablets/Strip": nonNegative.default(1),
  "Cost/Strip(Rs)": nonNegative.default(0),
  "MRP/Strip(Rs)": nonNegative.default(0),
  Stock: nonNegative.default(0),
  MinStock: nonNegative.default(0),
  ExpiryDate: z.string().trim().default(""),
  Batch: z.string().trim().default(""),
});
