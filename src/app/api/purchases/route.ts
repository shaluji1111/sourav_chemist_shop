import { NextRequest, NextResponse } from "next/server";
import { apiError, badRequest, requireApiSession } from "@/lib/api";
import { createPurchase } from "@/lib/inventory-service";
import { purchaseSchema } from "@/lib/schemas";

export async function POST(request: NextRequest) {
  const unauthorized = await requireApiSession(request);
  if (unauthorized) return unauthorized;

  try {
    const parsed = purchaseSchema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Check the highlighted purchase fields.", parsed.error.flatten());
    return NextResponse.json(await createPurchase(parsed.data), { status: 201 });
  } catch (error) {
    return apiError(error, "Unable to save the purchase bill.");
  }
}
