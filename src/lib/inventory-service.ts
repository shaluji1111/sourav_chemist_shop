import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { getDb, asNumber, asString } from "./db";
import { calculatePurchasePrice, normalizeSearch } from "./pricing";
import type { z } from "zod";
import type { adjustmentSchema, legacyRowSchema, purchaseSchema } from "./schemas";

export type MedicineFilter = "all" | "low" | "expiring" | "expired" | "missing";

export type MedicineSummary = {
  id: string;
  name: string;
  company: string;
  category: string;
  strength: string;
  form: string;
  packDescription: string;
  unitsPerPack: number;
  reorderLevel: number;
  stock: number;
  batchCount: number;
  nearestExpiry: string | null;
  latestBillRate: number | null;
  latestEffectiveCost: number | null;
  latestMrp: number | null;
  latestBillDate: string | null;
  latestInvoice: string;
  latestSupplier: string;
  latestBatch: string;
  source: string;
};

export type DashboardSummary = {
  totalMedicines: number;
  inventoryValue: number;
  lowStock: number;
  expiringSoon: number;
  expiredStock: number;
  missingPrice: number;
};

const rowToMedicine = (row: Record<string, unknown>): MedicineSummary => ({
  id: asString(row.id),
  name: asString(row.name),
  company: asString(row.company),
  category: asString(row.category),
  strength: asString(row.strength),
  form: asString(row.form),
  packDescription: asString(row.pack_description),
  unitsPerPack: asNumber(row.units_per_pack),
  reorderLevel: asNumber(row.reorder_level),
  stock: asNumber(row.stock),
  batchCount: asNumber(row.batch_count),
  nearestExpiry: row.nearest_expiry ? asString(row.nearest_expiry) : null,
  latestBillRate: row.latest_bill_rate === null || row.latest_bill_rate === undefined ? null : asNumber(row.latest_bill_rate),
  latestEffectiveCost:
    row.latest_effective_cost === null || row.latest_effective_cost === undefined
      ? null
      : asNumber(row.latest_effective_cost),
  latestMrp: row.latest_mrp === null || row.latest_mrp === undefined ? null : asNumber(row.latest_mrp),
  latestBillDate: row.latest_bill_date ? asString(row.latest_bill_date) : null,
  latestInvoice: asString(row.latest_invoice),
  latestSupplier: asString(row.latest_supplier),
  latestBatch: asString(row.latest_batch),
  source: asString(row.source),
});

const summaryCtes = `
  WITH stock AS (
    SELECT medicine_id,
      COALESCE(SUM(quantity_on_hand), 0) AS stock,
      SUM(CASE WHEN quantity_on_hand > 0 THEN 1 ELSE 0 END) AS batch_count,
      MIN(CASE WHEN quantity_on_hand > 0 AND expiry_date IS NOT NULL THEN expiry_date END) AS nearest_expiry
    FROM inventory_batches
    GROUP BY medicine_id
  ),
  ranked_prices AS (
    SELECT
      pl.medicine_id,
      pl.bill_rate,
      pl.effective_cost,
      pl.mrp,
      pl.batch_number,
      pb.bill_date,
      pb.invoice_number,
      pb.source,
      COALESCE(s.name, '') AS supplier_name,
      ROW_NUMBER() OVER (
        PARTITION BY pl.medicine_id
        ORDER BY pb.bill_date DESC, pl.created_at DESC
      ) AS price_rank
    FROM purchase_lines pl
    JOIN purchase_bills pb ON pb.id = pl.purchase_bill_id
    LEFT JOIN suppliers s ON s.id = pb.supplier_id
  ),
  latest AS (
    SELECT * FROM ranked_prices WHERE price_rank = 1
  )
`;

export async function listMedicines(
  q = "",
  filter: MedicineFilter = "all",
  limit = 100,
): Promise<{ items: MedicineSummary[]; summary: DashboardSummary }> {
  const db = getDb();
  const normalized = normalizeSearch(q);
  const like = `%${normalized}%`;
  const prefix = `${normalized}%`;

  const conditions: string[] = [];
  const args: (string | number)[] = [];
  if (normalized) {
    conditions.push(`(
      m.normalized_name LIKE ? OR
      m.normalized_company LIKE ? OR
      EXISTS (
        SELECT 1 FROM inventory_batches ibs
        WHERE ibs.medicine_id = m.id AND LOWER(ibs.batch_number) LIKE ?
      )
    )`);
    args.push(like, like, like);
  }
  if (filter === "low") {
    conditions.push("COALESCE(st.stock, 0) <= m.reorder_level");
  } else if (filter === "expiring") {
    conditions.push(`EXISTS (
      SELECT 1 FROM inventory_batches ibe
      WHERE ibe.medicine_id = m.id
        AND ibe.quantity_on_hand > 0
        AND ibe.expiry_date BETWEEN DATE('now') AND DATE('now', '+30 day')
    )`);
  } else if (filter === "expired") {
    conditions.push(`EXISTS (
      SELECT 1 FROM inventory_batches ibx
      WHERE ibx.medicine_id = m.id
        AND ibx.quantity_on_hand > 0
        AND ibx.expiry_date < DATE('now')
    )`);
  } else if (filter === "missing") {
    conditions.push("(l.bill_rate IS NULL OR l.bill_rate <= 0)");
  }

  const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
  const orderArgs: (string | number)[] = [];
  const order = normalized
    ? `ORDER BY
        CASE
          WHEN m.normalized_name = ? THEN 0
          WHEN m.normalized_name LIKE ? THEN 1
          ELSE 2
        END,
        m.name COLLATE NOCASE`
    : "ORDER BY m.name COLLATE NOCASE";
  if (normalized) orderArgs.push(normalized, prefix);

  const result = await db.execute({
    sql: `${summaryCtes}
      SELECT
        m.*,
        COALESCE(st.stock, 0) AS stock,
        COALESCE(st.batch_count, 0) AS batch_count,
        st.nearest_expiry,
        l.bill_rate AS latest_bill_rate,
        l.effective_cost AS latest_effective_cost,
        l.mrp AS latest_mrp,
        l.bill_date AS latest_bill_date,
        COALESCE(l.invoice_number, '') AS latest_invoice,
        COALESCE(l.supplier_name, '') AS latest_supplier,
        COALESCE(l.batch_number, '') AS latest_batch,
        COALESCE(l.source, '') AS source
      FROM medicines m
      LEFT JOIN stock st ON st.medicine_id = m.id
      LEFT JOIN latest l ON l.medicine_id = m.id
      ${where}
      ${order}
      LIMIT ?`,
    args: [...args, ...orderArgs, Math.min(Math.max(limit, 1), 500)],
  });

  const summaryResult = await db.execute(`${summaryCtes}
    SELECT
      COUNT(*) AS total_medicines,
      COALESCE(SUM(COALESCE(st.stock, 0) * COALESCE(l.effective_cost, 0)), 0) AS inventory_value,
      COALESCE(SUM(CASE WHEN COALESCE(st.stock, 0) <= m.reorder_level THEN 1 ELSE 0 END), 0) AS low_stock,
      COALESCE(SUM(CASE WHEN EXISTS (
        SELECT 1 FROM inventory_batches ibe
        WHERE ibe.medicine_id = m.id
          AND ibe.quantity_on_hand > 0
          AND ibe.expiry_date BETWEEN DATE('now') AND DATE('now', '+30 day')
      ) THEN 1 ELSE 0 END), 0) AS expiring_soon,
      COALESCE(SUM(CASE WHEN EXISTS (
        SELECT 1 FROM inventory_batches ibx
        WHERE ibx.medicine_id = m.id
          AND ibx.quantity_on_hand > 0
          AND ibx.expiry_date < DATE('now')
      ) THEN 1 ELSE 0 END), 0) AS expired_stock,
      COALESCE(SUM(CASE WHEN l.bill_rate IS NULL OR l.bill_rate <= 0 THEN 1 ELSE 0 END), 0) AS missing_price
    FROM medicines m
    LEFT JOIN stock st ON st.medicine_id = m.id
    LEFT JOIN latest l ON l.medicine_id = m.id`);

  const summaryRow = summaryResult.rows[0] ?? {};
  return {
    items: result.rows.map((row) => rowToMedicine(row as Record<string, unknown>)),
    summary: {
      totalMedicines: asNumber(summaryRow.total_medicines),
      inventoryValue: asNumber(summaryRow.inventory_value),
      lowStock: asNumber(summaryRow.low_stock),
      expiringSoon: asNumber(summaryRow.expiring_soon),
      expiredStock: asNumber(summaryRow.expired_stock),
      missingPrice: asNumber(summaryRow.missing_price),
    },
  };
}

export async function getMedicineDetail(id: string) {
  const db = getDb();
  const medicineResult = await db.execute({
    sql: "SELECT * FROM medicines WHERE id = ?",
    args: [id],
  });
  if (!medicineResult.rows[0]) return null;

  const [batchResult, purchaseResult, movementResult, auditResult] = await Promise.all([
    db.execute({
      sql: `SELECT id, batch_number, expiry_date, quantity_on_hand, purchase_line_id, created_at
            FROM inventory_batches
            WHERE medicine_id = ?
            ORDER BY
              CASE WHEN quantity_on_hand > 0 THEN 0 ELSE 1 END,
              CASE WHEN expiry_date IS NULL THEN 1 ELSE 0 END,
              expiry_date ASC,
              created_at DESC`,
      args: [id],
    }),
    db.execute({
      sql: `SELECT
              pl.*,
              pb.invoice_number,
              pb.bill_date,
              pb.source,
              COALESCE(s.name, '') AS supplier_name
            FROM purchase_lines pl
            JOIN purchase_bills pb ON pb.id = pl.purchase_bill_id
            LEFT JOIN suppliers s ON s.id = pb.supplier_id
            WHERE pl.medicine_id = ?
            ORDER BY pb.bill_date DESC, pl.created_at DESC`,
      args: [id],
    }),
    db.execute({
      sql: `SELECT
              sm.id,
              sm.movement_type,
              sm.quantity_delta,
              sm.reason,
              sm.created_at,
              COALESCE(ib.batch_number, '') AS batch_number
            FROM stock_movements sm
            LEFT JOIN inventory_batches ib ON ib.id = sm.batch_id
            WHERE sm.medicine_id = ?
            ORDER BY sm.created_at DESC
            LIMIT 100`,
      args: [id],
    }),
    db.execute({
      sql: `SELECT id, entity_id, action, before_json, after_json, created_at
            FROM audit_log
            WHERE entity_type = 'purchase_line'
              AND entity_id IN (SELECT id FROM purchase_lines WHERE medicine_id = ?)
            ORDER BY created_at DESC`,
      args: [id],
    }),
  ]);

  return {
    medicine: medicineResult.rows[0],
    batches: batchResult.rows,
    purchases: purchaseResult.rows,
    movements: movementResult.rows,
    audit: auditResult.rows,
  };
}

type PurchaseInput = z.infer<typeof purchaseSchema>;

export async function createPurchase(input: PurchaseInput) {
  const db = getDb();
  const tx = await db.transaction("write");
  const now = new Date().toISOString();
  const billId = randomUUID();
  const duplicateMatches: { entered: string; matched: string }[] = [];

  try {
    const supplierNormalized = normalizeSearch(input.supplier.name);
    const supplierQuery = await tx.execute({
      sql: "SELECT id, name FROM suppliers WHERE normalized_name = ?",
      args: [supplierNormalized],
    });
    let supplierId = asString(supplierQuery.rows[0]?.id);
    if (!supplierId) {
      supplierId = randomUUID();
      await tx.execute({
        sql: `INSERT INTO suppliers
          (id, name, normalized_name, phone, gst_number, notes, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, '', ?, ?)`,
        args: [
          supplierId,
          input.supplier.name,
          supplierNormalized,
          input.supplier.phone,
          input.supplier.gstNumber,
          now,
          now,
        ],
      });
    } else {
      await tx.execute({
        sql: `UPDATE suppliers SET
          phone = CASE WHEN ? <> '' THEN ? ELSE phone END,
          gst_number = CASE WHEN ? <> '' THEN ? ELSE gst_number END,
          updated_at = ?
          WHERE id = ?`,
        args: [
          input.supplier.phone,
          input.supplier.phone,
          input.supplier.gstNumber,
          input.supplier.gstNumber,
          now,
          supplierId,
        ],
      });
    }

    await tx.execute({
      sql: `INSERT INTO purchase_bills
        (id, supplier_id, invoice_number, bill_date, notes, source, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, 'manual', ?, ?)`,
      args: [billId, supplierId, input.invoiceNumber, input.billDate, input.notes, now, now],
    });

    for (const line of input.lines) {
      let medicineId = line.medicineId ?? "";
      let medicineName = line.medicineName;
      if (medicineId) {
        const existingById = await tx.execute({
          sql: "SELECT id, name FROM medicines WHERE id = ?",
          args: [medicineId],
        });
        if (!existingById.rows[0]) throw new Error(`Medicine "${line.medicineName}" no longer exists.`);
        medicineName = asString(existingById.rows[0].name);
      } else {
        const normalizedName = normalizeSearch(line.medicineName);
        const normalizedCompany = normalizeSearch(line.company);
        const existing = await tx.execute({
          sql: `SELECT id, name FROM medicines
                WHERE normalized_name = ? AND normalized_company = ?
                ORDER BY created_at ASC LIMIT 1`,
          args: [normalizedName, normalizedCompany],
        });
        if (existing.rows[0]) {
          medicineId = asString(existing.rows[0].id);
          medicineName = asString(existing.rows[0].name);
          duplicateMatches.push({ entered: line.medicineName, matched: medicineName });
        } else {
          medicineId = randomUUID();
          await tx.execute({
            sql: `INSERT INTO medicines (
                id, name, normalized_name, company, normalized_company, category,
                strength, form, pack_description, units_per_pack, reorder_level,
                created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            args: [
              medicineId,
              line.medicineName,
              normalizedName,
              line.company,
              normalizedCompany,
              line.category,
              line.strength,
              line.form,
              line.packDescription,
              line.unitsPerPack,
              line.reorderLevel,
              now,
              now,
            ],
          });
        }
      }

      await tx.execute({
        sql: `UPDATE medicines SET
          company = CASE WHEN ? <> '' THEN ? ELSE company END,
          normalized_company = CASE WHEN ? <> '' THEN ? ELSE normalized_company END,
          category = CASE WHEN ? <> '' THEN ? ELSE category END,
          strength = CASE WHEN ? <> '' THEN ? ELSE strength END,
          form = CASE WHEN ? <> '' THEN ? ELSE form END,
          pack_description = CASE WHEN ? <> '' THEN ? ELSE pack_description END,
          units_per_pack = ?,
          reorder_level = ?,
          updated_at = ?
          WHERE id = ?`,
        args: [
          line.company,
          line.company,
          normalizeSearch(line.company),
          normalizeSearch(line.company),
          line.category,
          line.category,
          line.strength,
          line.strength,
          line.form,
          line.form,
          line.packDescription,
          line.packDescription,
          line.unitsPerPack,
          line.reorderLevel,
          now,
          medicineId,
        ],
      });

      const pricing = calculatePurchasePrice(line);
      const lineId = randomUUID();
      const batchId = randomUUID();
      const receivedQuantity = line.purchasedQuantity + line.freeQuantity;

      await tx.execute({
        sql: `INSERT INTO purchase_lines (
            id, purchase_bill_id, medicine_id, batch_number, expiry_date,
            purchased_quantity, free_quantity, bill_rate, discount_percent,
            gst_percent, mrp, final_line_total, effective_cost, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          lineId,
          billId,
          medicineId,
          line.batchNumber,
          line.expiryDate || null,
          line.purchasedQuantity,
          line.freeQuantity,
          line.billRate,
          line.discountPercent,
          line.gstPercent,
          line.mrp,
          pricing.finalLineTotal,
          pricing.effectiveCost,
          now,
          now,
        ],
      });
      await tx.execute({
        sql: `INSERT INTO inventory_batches (
          id, medicine_id, purchase_line_id, batch_number, expiry_date,
          quantity_on_hand, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          batchId,
          medicineId,
          lineId,
          line.batchNumber,
          line.expiryDate || null,
          receivedQuantity,
          now,
          now,
        ],
      });
      await tx.execute({
        sql: `INSERT INTO stock_movements (
          id, medicine_id, batch_id, purchase_line_id, movement_type,
          quantity_delta, reason, created_at
        ) VALUES (?, ?, ?, ?, 'purchase', ?, ?, ?)`,
        args: [
          randomUUID(),
          medicineId,
          batchId,
          lineId,
          receivedQuantity,
          `Purchase bill ${input.invoiceNumber || input.billDate} from ${input.supplier.name}`,
          now,
        ],
      });
    }

    await tx.commit();
    return { billId, duplicateMatches };
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}

type AdjustmentInput = z.infer<typeof adjustmentSchema>;

export async function createStockAdjustment(input: AdjustmentInput) {
  const db = getDb();
  const tx = await db.transaction("write");
  const now = new Date().toISOString();

  try {
    const medicine = await tx.execute({
      sql: "SELECT id, name FROM medicines WHERE id = ?",
      args: [input.medicineId],
    });
    if (!medicine.rows[0]) throw new Error("Medicine not found.");

    let batchId = input.batchId ?? "";
    if (!batchId) {
      if (input.quantityDelta < 0) throw new Error("Select a batch before reducing stock.");
      batchId = randomUUID();
      await tx.execute({
        sql: `INSERT INTO inventory_batches (
          id, medicine_id, purchase_line_id, batch_number, expiry_date,
          quantity_on_hand, created_at, updated_at
        ) VALUES (?, ?, NULL, ?, ?, 0, ?, ?)`,
        args: [batchId, input.medicineId, input.batchNumber, input.expiryDate || null, now, now],
      });
    }

    const batch = await tx.execute({
      sql: `SELECT id, quantity_on_hand FROM inventory_batches
            WHERE id = ? AND medicine_id = ?`,
      args: [batchId, input.medicineId],
    });
    if (!batch.rows[0]) throw new Error("The selected batch was not found.");

    const before = asNumber(batch.rows[0].quantity_on_hand);
    const after = before + input.quantityDelta;
    if (after < 0) throw new Error(`Only ${before} packs are available in this batch.`);

    await tx.execute({
      sql: "UPDATE inventory_batches SET quantity_on_hand = ?, updated_at = ? WHERE id = ?",
      args: [after, now, batchId],
    });
    await tx.execute({
      sql: `INSERT INTO stock_movements (
        id, medicine_id, batch_id, purchase_line_id, movement_type,
        quantity_delta, reason, created_at
      ) VALUES (?, ?, ?, NULL, ?, ?, ?, ?)`,
      args: [
        randomUUID(),
        input.medicineId,
        batchId,
        input.movementType,
        input.quantityDelta,
        input.reason,
        now,
      ],
    });
    await tx.commit();
    return { batchId, quantityOnHand: after };
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}

export async function updatePurchaseLinePrice(
  lineId: string,
  input: { billRate: number; discountPercent: number; gstPercent: number; mrp: number },
) {
  const db = getDb();
  const tx = await db.transaction("write");
  const now = new Date().toISOString();

  try {
    const result = await tx.execute({
      sql: "SELECT * FROM purchase_lines WHERE id = ?",
      args: [lineId],
    });
    const before = result.rows[0];
    if (!before) throw new Error("Purchase line not found.");

    const pricing = calculatePurchasePrice({
      purchasedQuantity: asNumber(before.purchased_quantity),
      freeQuantity: asNumber(before.free_quantity),
      billRate: input.billRate,
      discountPercent: input.discountPercent,
      gstPercent: input.gstPercent,
    });
    const after = {
      ...before,
      bill_rate: input.billRate,
      discount_percent: input.discountPercent,
      gst_percent: input.gstPercent,
      mrp: input.mrp,
      final_line_total: pricing.finalLineTotal,
      effective_cost: pricing.effectiveCost,
      updated_at: now,
    };

    await tx.execute({
      sql: `UPDATE purchase_lines SET
        bill_rate = ?, discount_percent = ?, gst_percent = ?, mrp = ?,
        final_line_total = ?, effective_cost = ?, updated_at = ?
        WHERE id = ?`,
      args: [
        input.billRate,
        input.discountPercent,
        input.gstPercent,
        input.mrp,
        pricing.finalLineTotal,
        pricing.effectiveCost,
        now,
        lineId,
      ],
    });
    await tx.execute({
      sql: `INSERT INTO audit_log (
        id, entity_type, entity_id, action, before_json, after_json, created_at
      ) VALUES (?, 'purchase_line', ?, 'price_correction', ?, ?, ?)`,
      args: [randomUUID(), lineId, JSON.stringify(before), JSON.stringify(after), now],
    });
    await tx.commit();
    return after;
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}

type LegacyRow = z.infer<typeof legacyRowSchema>;

export async function importLegacyRows(filename: string, rows: LegacyRow[]) {
  const canonical = JSON.stringify(
    rows.map((row) => ({
      ...row,
      Name: normalizeSearch(row.Name),
      Company: normalizeSearch(row.Company),
    })),
  );
  const importHash = createHash("sha256").update(canonical).digest("hex");
  const db = getDb();
  const existing = await db.execute({
    sql: "SELECT id, rows_imported, created_at FROM legacy_imports WHERE import_hash = ?",
    args: [importHash],
  });
  if (existing.rows[0]) {
    return {
      alreadyImported: true,
      imported: asNumber(existing.rows[0].rows_imported),
      created: 0,
      reused: 0,
      skipped: 0,
    };
  }

  const tx = await db.transaction("write");
  const now = new Date().toISOString();
  const billId = randomUUID();
  let created = 0;
  let reused = 0;
  let skipped = 0;

  try {
    await tx.execute({
      sql: `INSERT INTO purchase_bills (
        id, supplier_id, invoice_number, bill_date, notes, source, created_at, updated_at
      ) VALUES (?, NULL, ?, ?, ?, 'legacy', ?, ?)`,
      args: [
        billId,
        `LEGACY-${now.slice(0, 10)}`,
        now.slice(0, 10),
        `Imported from ${filename || "MediStock CSV"}`,
        now,
        now,
      ],
    });

    for (const row of rows) {
      if (!row.Name) {
        skipped += 1;
        continue;
      }
      const normalizedName = normalizeSearch(row.Name);
      const normalizedCompany = normalizeSearch(row.Company);
      const existingMedicine = await tx.execute({
        sql: `SELECT id FROM medicines
              WHERE normalized_name = ? AND normalized_company = ?
              ORDER BY created_at ASC LIMIT 1`,
        args: [normalizedName, normalizedCompany],
      });
      let medicineId = asString(existingMedicine.rows[0]?.id);
      if (medicineId) {
        reused += 1;
      } else {
        medicineId = randomUUID();
        created += 1;
        await tx.execute({
          sql: `INSERT INTO medicines (
            id, name, normalized_name, company, normalized_company, category,
            strength, form, pack_description, units_per_pack, reorder_level,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, '', '', ?, ?, ?, ?, ?)`,
          args: [
            medicineId,
            row.Name,
            normalizedName,
            row.Company,
            normalizedCompany,
            row.Category || "Other",
            `${row["Tablets/Strip"] || 1} units`,
            Math.max(1, row["Tablets/Strip"] || 1),
            row.MinStock,
            now,
            now,
          ],
        });
      }

      const lineId = randomUUID();
      const stock = row.Stock;
      const finalTotal = Math.round(stock * row["Cost/Strip(Rs)"] * 100) / 100;
      await tx.execute({
        sql: `INSERT INTO purchase_lines (
          id, purchase_bill_id, medicine_id, batch_number, expiry_date,
          purchased_quantity, free_quantity, bill_rate, discount_percent,
          gst_percent, mrp, final_line_total, effective_cost, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, 0, 0, ?, ?, ?, ?, ?)`,
        args: [
          lineId,
          billId,
          medicineId,
          row.Batch,
          row.ExpiryDate || null,
          stock,
          row["Cost/Strip(Rs)"],
          row["MRP/Strip(Rs)"],
          finalTotal,
          row["Cost/Strip(Rs)"],
          now,
          now,
        ],
      });

      if (stock > 0) {
        const batchId = randomUUID();
        await tx.execute({
          sql: `INSERT INTO inventory_batches (
            id, medicine_id, purchase_line_id, batch_number, expiry_date,
            quantity_on_hand, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [batchId, medicineId, lineId, row.Batch, row.ExpiryDate || null, stock, now, now],
        });
        await tx.execute({
          sql: `INSERT INTO stock_movements (
            id, medicine_id, batch_id, purchase_line_id, movement_type,
            quantity_delta, reason, created_at
          ) VALUES (?, ?, ?, ?, 'legacy_import', ?, 'Legacy opening balance', ?)`,
          args: [randomUUID(), medicineId, batchId, lineId, stock, now],
        });
      }
    }

    await tx.execute({
      sql: `INSERT INTO legacy_imports
        (id, import_hash, source_filename, rows_imported, created_at)
        VALUES (?, ?, ?, ?, ?)`,
      args: [randomUUID(), importHash, filename || "MediStock.csv", rows.length - skipped, now],
    });
    await tx.commit();
    return {
      alreadyImported: false,
      imported: rows.length - skipped,
      created,
      reused,
      skipped,
    };
  } catch (error) {
    await tx.rollback();
    throw error;
  }
}

function csvCell(value: unknown): string {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

function toCsv(headers: string[], rows: unknown[][]): string {
  return `\uFEFF${[headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
}

export async function exportInventoryCsv(): Promise<string> {
  const { items } = await listMedicines("", "all", 5000);
  return toCsv(
    [
      "Name",
      "Company",
      "Category",
      "Pack",
      "Units/Pack",
      "Latest Bill Rate (Rs)",
      "Effective Cost (Rs)",
      "MRP (Rs)",
      "Stock",
      "Reorder Level",
      "Nearest Expiry",
      "Latest Supplier",
      "Latest Invoice",
      "Latest Bill Date",
      "Source",
    ],
    items.map((item) => [
      item.name,
      item.company,
      item.category,
      item.packDescription,
      item.unitsPerPack,
      item.latestBillRate ?? "",
      item.latestEffectiveCost ?? "",
      item.latestMrp ?? "",
      item.stock,
      item.reorderLevel,
      item.nearestExpiry ?? "",
      item.latestSupplier,
      item.latestInvoice,
      item.latestBillDate ?? "",
      item.source,
    ]),
  );
}

export async function exportPriceHistoryCsv(): Promise<string> {
  const result = await getDb().execute(`
    SELECT
      m.name,
      m.company,
      pb.bill_date,
      pb.invoice_number,
      COALESCE(s.name, '') AS supplier,
      pl.batch_number,
      pl.expiry_date,
      pl.purchased_quantity,
      pl.free_quantity,
      pl.bill_rate,
      pl.discount_percent,
      pl.gst_percent,
      pl.effective_cost,
      pl.mrp,
      pb.source
    FROM purchase_lines pl
    JOIN medicines m ON m.id = pl.medicine_id
    JOIN purchase_bills pb ON pb.id = pl.purchase_bill_id
    LEFT JOIN suppliers s ON s.id = pb.supplier_id
    ORDER BY m.name COLLATE NOCASE, pb.bill_date DESC, pl.created_at DESC
  `);
  return toCsv(
    [
      "Medicine",
      "Company",
      "Bill Date",
      "Invoice",
      "Supplier",
      "Batch",
      "Expiry",
      "Purchased Qty",
      "Free Qty",
      "Bill Rate (Rs)",
      "Discount %",
      "GST %",
      "Effective Cost (Rs)",
      "MRP (Rs)",
      "Source",
    ],
    result.rows.map((row) => [
      row.name,
      row.company,
      row.bill_date,
      row.invoice_number,
      row.supplier,
      row.batch_number,
      row.expiry_date,
      row.purchased_quantity,
      row.free_quantity,
      row.bill_rate,
      row.discount_percent,
      row.gst_percent,
      row.effective_cost,
      row.mrp,
      row.source,
    ]),
  );
}
