import { neon, neonConfig, Pool as NeonPool } from "@neondatabase/serverless";
import { drizzle as drizzleHttp } from "drizzle-orm/neon-http";
import { drizzle as drizzleNeonPool } from "drizzle-orm/neon-serverless";
import { drizzle as drizzleNodePg } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import pg from "pg";
import * as schema from "./schema/index";

export { schema };

/** Driver-agnostic DB type used by every service function. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

/**
 * DATABASE_DRIVER:
 *  - "neon-http" (default): Vercel functions → Neon over HTTPS, no pool needed.
 *  - "neon-ws":   long-lived services (realtime, jobs) → Neon pooled WebSocket.
 *  - "pg":        any standard Postgres (local dev, CI, self-hosted Home Bridge).
 *
 * Note: neon-http does not support interactive transactions; services use
 * db.batch-free patterns or run under neon-ws/pg when they need them.
 */
export function getDb(url = process.env.DATABASE_URL, driver = process.env.DATABASE_DRIVER ?? "neon-http"): Db {
  if (!url) throw new Error("DATABASE_URL is not set — see docs/DEPLOYMENT.md (Neon section)");
  if (driver === "pg") return drizzleNodePg(new pg.Pool({ connectionString: url, max: 5 }), { schema }) as unknown as Db;
  if (driver === "neon-ws") {
    neonConfig.webSocketConstructor = globalThis.WebSocket;
    return drizzleNeonPool(new NeonPool({ connectionString: url, max: 5 }), { schema }) as unknown as Db;
  }
  return drizzleHttp(neon(url), { schema }) as unknown as Db;
}

let cached: Db | null = null;
/**
 * Process-wide singleton for route handlers. Returned as a lazy proxy so
 * the connection (and the DATABASE_URL check) only happens on first use —
 * unauthenticated requests are rejected without touching the database.
 */
const lazy = new Proxy({} as Db, {
  get(_t, prop) {
    cached ??= getDb();
    const v = (cached as unknown as Record<string | symbol, unknown>)[prop];
    return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(cached) : v;
  },
});
export function db(): Db {
  return lazy;
}
