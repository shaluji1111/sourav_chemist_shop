import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { apiError, badRequest, requireApiSession } from "@/lib/api";
import { importLegacyRows } from "@/lib/inventory-service";
import { legacyRowSchema } from "@/lib/schemas";

const importSchema = z.object({
  filename: z.string().trim().max(255).default("MediStock.csv"),
  rows: z.array(legacyRowSchema).min(1).max(5000),
});

export async function POST(request: NextRequest) {
  const unauthorized = await requireApiSession(request);
  if (unauthorized) return unauthorized;

  try {
    const parsed = importSchema.safeParse(await request.json());
    if (!parsed.success) return badRequest("The CSV contains invalid or missing values.", parsed.error.flatten());
    return NextResponse.json(await importLegacyRows(parsed.data.filename, parsed.data.rows));
  } catch (error) {
    return apiError(error, "Unable to import the legacy inventory.");
  }
}
