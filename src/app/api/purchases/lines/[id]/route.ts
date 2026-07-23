import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { apiError, badRequest, requireApiSession } from "@/lib/api";
import { updatePurchaseLinePrice } from "@/lib/inventory-service";

const correctionSchema = z.object({
  billRate: z.coerce.number().finite().min(0),
  discountPercent: z.coerce.number().finite().min(0).max(100),
  gstPercent: z.coerce.number().finite().min(0).max(100),
  mrp: z.coerce.number().finite().min(0),
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const unauthorized = await requireApiSession(request);
  if (unauthorized) return unauthorized;

  try {
    const parsed = correctionSchema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Enter valid price values.", parsed.error.flatten());
    const { id } = await params;
    return NextResponse.json(await updatePurchaseLinePrice(id, parsed.data));
  } catch (error) {
    return apiError(error, "Unable to correct the purchase price.");
  }
}
