import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { hasRequestSession } from "./auth";

export async function requireApiSession(request: NextRequest): Promise<NextResponse | null> {
  if (await hasRequestSession(request)) return null;
  return NextResponse.json({ error: "Your session has expired. Please unlock the shop again." }, { status: 401 });
}

export function apiError(error: unknown, fallback = "Something went wrong."): NextResponse {
  const message = error instanceof Error ? error.message : fallback;
  console.error(error);
  return NextResponse.json({ error: message || fallback }, { status: 500 });
}

export function badRequest(message: string, details?: unknown): NextResponse {
  return NextResponse.json({ error: message, details }, { status: 400 });
}
