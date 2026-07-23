import "server-only";

import { createClient, type Client } from "@libsql/client";

declare global {
  var __medistockDb: Client | undefined;
}

export function getDb(): Client {
  if (global.__medistockDb) return global.__medistockDb;

  const url = process.env.TURSO_DATABASE_URL;
  if (!url) {
    throw new Error("TURSO_DATABASE_URL is not configured.");
  }

  global.__medistockDb = createClient({
    url,
    authToken: process.env.TURSO_AUTH_TOKEN,
  });

  return global.__medistockDb;
}

export function asNumber(value: unknown): number {
  return Number(value ?? 0);
}

export function asString(value: unknown): string {
  return value === null || value === undefined ? "" : String(value);
}
