import { sql } from "drizzle-orm";
import { getDb } from "./client";

export async function checkDatabase(url = process.env.DATABASE_URL) {
  if (!url) return { ok: false as const, error: "DATABASE_URL not set" };
  const started = Date.now();
  try {
    const db = getDb(url);
    const res = await db.execute(sql`select version() as v, (select extversion from pg_extension where extname='postgis') as postgis`);
    const row = ((res as unknown as { rows?: unknown[] }).rows ?? (res as unknown as unknown[]))[0] as { v: string; postgis: string | null } | undefined;
    return { ok: true as const, latencyMs: Date.now() - started, version: row?.v?.split(" on ")[0], postgis: row?.postgis ?? null };
  } catch (e) {
    return { ok: false as const, latencyMs: Date.now() - started, error: (e as Error).message };
  }
}
