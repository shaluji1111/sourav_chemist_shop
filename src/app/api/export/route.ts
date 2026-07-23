import { NextRequest, NextResponse } from "next/server";
import { apiError, requireApiSession } from "@/lib/api";
import { exportInventoryCsv, exportPriceHistoryCsv } from "@/lib/inventory-service";

export async function GET(request: NextRequest) {
  const unauthorized = await requireApiSession(request);
  if (unauthorized) return unauthorized;

  try {
    const history = request.nextUrl.searchParams.get("type") === "history";
    const csv = history ? await exportPriceHistoryCsv() : await exportInventoryCsv();
    const filename = `MediStock_${history ? "Price_History" : "Inventory"}_${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    return new NextResponse(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return apiError(error, "Unable to export inventory.");
  }
}
