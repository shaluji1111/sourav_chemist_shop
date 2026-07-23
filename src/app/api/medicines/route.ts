import { NextRequest, NextResponse } from "next/server";
import { apiError, requireApiSession } from "@/lib/api";
import { listMedicines, type MedicineFilter } from "@/lib/inventory-service";

const validFilters = new Set<MedicineFilter>(["all", "low", "expiring", "expired", "missing"]);

export async function GET(request: NextRequest) {
  const unauthorized = await requireApiSession(request);
  if (unauthorized) return unauthorized;

  try {
    const q = request.nextUrl.searchParams.get("q") ?? "";
    const requestedFilter = request.nextUrl.searchParams.get("filter") as MedicineFilter | null;
    const filter = requestedFilter && validFilters.has(requestedFilter) ? requestedFilter : "all";
    const limit = Number(request.nextUrl.searchParams.get("limit") || 100);
    return NextResponse.json(await listMedicines(q, filter, limit));
  } catch (error) {
    return apiError(error, "Unable to load medicines.");
  }
}
