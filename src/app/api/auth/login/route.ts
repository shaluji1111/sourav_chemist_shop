import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  SESSION_COOKIE,
  clearLoginFailures,
  createSessionToken,
  getLoginBlock,
  recordLoginFailure,
  requestKey,
  sessionCookieOptions,
  verifyShopPin,
} from "@/lib/auth";
import { apiError, badRequest } from "@/lib/api";

const loginSchema = z.object({
  pin: z.string().regex(/^\d{4,12}$/),
});

export async function POST(request: NextRequest) {
  try {
    const parsed = loginSchema.safeParse(await request.json());
    if (!parsed.success) return badRequest("Enter the 4–12 digit shop PIN.");

    const keyHash = requestKey(request);
    const blockedUntil = await getLoginBlock(keyHash);
    if (blockedUntil) {
      return NextResponse.json(
        {
          error: `Too many attempts. Try again after ${blockedUntil.toLocaleTimeString("en-IN", {
            hour: "2-digit",
            minute: "2-digit",
          })}.`,
        },
        { status: 429 },
      );
    }

    if (!(await verifyShopPin(parsed.data.pin))) {
      const nextBlock = await recordLoginFailure(keyHash);
      return NextResponse.json(
        {
          error: nextBlock
            ? "Too many incorrect attempts. Login is locked for 15 minutes."
            : "That PIN is incorrect.",
        },
        { status: nextBlock ? 429 : 401 },
      );
    }

    await clearLoginFailures(keyHash);
    const response = NextResponse.json({ ok: true });
    response.cookies.set(SESSION_COOKIE, await createSessionToken(), sessionCookieOptions);
    return response;
  } catch (error) {
    return apiError(error, "Unable to unlock the shop.");
  }
}
