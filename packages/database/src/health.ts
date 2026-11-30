import { neon } from "@neondatabase/serverless";

export async function checkDatabase(url = process.env.DATABASE_URL) {
  if (!url) return { ok: false as const, error: "DATABASE_URL not set" };
  const started = Date.now();
  try {
    const sql = neon(url);
    const rows = (await sql`select version() as v, (select extversion from pg_extension where extname='postgis') as postgis`) as Array<{ v: string; postgis: string | null }>;
    return { ok: true as const, latencyMs: Date.now() - started, version: rows[0]?.v, postgis: rows[0]?.postgis ?? null };
  } catch (e) {
    return { ok: false as const, latencyMs: Date.now() - started, error: (e as Error).message };
  }
}
