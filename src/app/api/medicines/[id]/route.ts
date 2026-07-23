import { NextRequest, NextResponse } from "next/server";
import { apiError, requireApiSession } from "@/lib/api";
import { getMedicineDetail } from "@/lib/inventory-service";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const unauthorized = await requireApiSession(request);
  if (unauthorized) return unauthorized;

  try {
    const { id } = await params;
    const detail = await getMedicineDetail(id);
    if (!detail) return NextResponse.json({ error: "Medicine not found." }, { status: 404 });
    return NextResponse.json(detail);
  } catch (error) {
    return apiError(error, "Unable to load medicine history.");
  }
}
