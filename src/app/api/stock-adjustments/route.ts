import { NextRequest, NextResponse } from "next/server";
import { apiError, badRequest, requireApiSession } from "@/lib/api";
import { createStockAdjustment } from "@/lib/inventory-service";
import { adjustmentSchema } from "@/lib/schemas";

export async function POST(request: NextRequest) {
  const unauthorized = await requireApiSession(request);
  if (unauthorized) return unauthorized;

  try {
    const parsed = adjustmentSchema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Check the stock adjustment.", parsed.error.flatten());
    return NextResponse.json(await createStockAdjustment(parsed.data), { status: 201 });
  } catch (error) {
    return apiError(error, "Unable to save the stock adjustment.");
  }
}
