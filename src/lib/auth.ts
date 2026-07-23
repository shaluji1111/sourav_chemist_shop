import "server-only";

import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { createHash } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { getDb } from "./db";

export const SESSION_COOKIE = "medistock_session";
const SESSION_DURATION_SECONDS = 12 * 60 * 60;
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;

function sessionKey(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET must contain at least 32 characters.");
  }
  return new TextEncoder().encode(secret);
}

export async function createSessionToken(): Promise<string> {
  return new SignJWT({ scope: "shop" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("shared-shop")
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DURATION_SECONDS}s`)
    .sign(sessionKey());
}

export async function verifySessionToken(token?: string): Promise<boolean> {
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, sessionKey());
    return payload.sub === "shared-shop" && payload.scope === "shop";
  } catch {
    return false;
  }
}

export async function hasPageSession(): Promise<boolean> {
  const store = await cookies();
  return verifySessionToken(store.get(SESSION_COOKIE)?.value);
}

export async function requirePageSession(): Promise<void> {
  if (!(await hasPageSession())) redirect("/login");
}

export async function hasRequestSession(request: NextRequest): Promise<boolean> {
  return verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value);
}

export async function verifyShopPin(pin: string): Promise<boolean> {
  const hash = process.env.SHOP_PIN_HASH;
  if (!hash) throw new Error("SHOP_PIN_HASH is not configured.");
  return bcrypt.compare(pin, hash);
}

export function requestKey(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const address = forwarded || request.headers.get("x-real-ip") || "local";
  return createHash("sha256").update(address).digest("hex");
}

export async function getLoginBlock(keyHash: string): Promise<Date | null> {
  const result = await getDb().execute({
    sql: "SELECT blocked_until FROM auth_attempts WHERE key_hash = ?",
    args: [keyHash],
  });
  const raw = result.rows[0]?.blocked_until;
  if (!raw) return null;
  const blockedUntil = new Date(String(raw));
  return blockedUntil.getTime() > Date.now() ? blockedUntil : null;
}

export async function recordLoginFailure(keyHash: string): Promise<Date | null> {
  const db = getDb();
  const now = new Date();
  const result = await db.execute({
    sql: "SELECT attempts, window_started FROM auth_attempts WHERE key_hash = ?",
    args: [keyHash],
  });
  const row = result.rows[0];
  const windowStarted = row?.window_started ? new Date(String(row.window_started)) : now;
  const expired = now.getTime() - windowStarted.getTime() > ATTEMPT_WINDOW_MS;
  const attempts = expired ? 1 : Number(row?.attempts ?? 0) + 1;
  const blockedUntil = attempts >= MAX_ATTEMPTS ? new Date(now.getTime() + ATTEMPT_WINDOW_MS) : null;

  await db.execute({
    sql: `INSERT INTO auth_attempts (key_hash, attempts, window_started, blocked_until)
          VALUES (?, ?, ?, ?)
          ON CONFLICT(key_hash) DO UPDATE SET
            attempts = excluded.attempts,
            window_started = excluded.window_started,
            blocked_until = excluded.blocked_until`,
    args: [
      keyHash,
      attempts,
      (expired ? now : windowStarted).toISOString(),
      blockedUntil?.toISOString() ?? null,
    ],
  });

  return blockedUntil;
}

export async function clearLoginFailures(keyHash: string): Promise<void> {
  await getDb().execute({
    sql: "DELETE FROM auth_attempts WHERE key_hash = ?",
    args: [keyHash],
  });
}

export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/",
  maxAge: SESSION_DURATION_SECONDS,
};
