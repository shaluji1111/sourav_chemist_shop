import { createClient } from "@libsql/client";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

process.loadEnvFile?.(".env.local");

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;

if (!url) {
  console.error("TURSO_DATABASE_URL is required.");
  process.exit(1);
}

const client = createClient({ url, authToken });
const sql = await readFile(resolve("migrations/0001_initial.sql"), "utf8");
const statements = sql
  .split("-- statement-breakpoint")
  .map((statement) => statement.trim())
  .filter(Boolean);

for (const statement of statements) {
  await client.execute(statement);
}

console.log(`Applied ${statements.length} schema statements to ${new URL(url).host || url}.`);
client.close();
