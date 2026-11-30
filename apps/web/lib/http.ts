import { AppError, auth, configFromEnv, hashIp, mailerFromEnv, notifications, type AuthContext, type Config, type Mailer } from "@around-you/api-core";
import { db, type Db } from "@around-you/database";
import { ExpoPushProvider, type PushProvider } from "@around-you/notifications";

export interface Deps {
  db: () => Db;
  cfg: Config;
  mailer: Mailer;
  push: PushProvider | null;
  rt: notifications.RealtimePublisher;
}

let deps: Deps | null = null;
export function getDeps(): Deps {
  deps ??= {
    db,
    cfg: configFromEnv(),
    mailer: mailerFromEnv(),
    push: process.env.PUSH_ENABLED === "true" ? new ExpoPushProvider(process.env.EXPO_ACCESS_TOKEN) : null,
    rt: process.env.REALTIME_URL && process.env.REALTIME_PUBLISH_SECRET
      ? notifications.httpPublisher(process.env.REALTIME_URL, process.env.REALTIME_PUBLISH_SECRET)
      : notifications.noopPublisher,
  };
  return deps;
}
export const setDepsForTesting = (d: Deps | null) => (deps = d);

export interface RequestCtx {
  req: Request;
  params: Record<string, string>;
  query: URLSearchParams;
  body: () => Promise<unknown>;
  ip: string | null;
  ipHash: string | null;
  deps: Deps;
  /** Throws 401 if not signed in. */
  user: () => Promise<AuthContext>;
}

export type Handler = (c: RequestCtx) => Promise<unknown>;
export interface RouteDef {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string; // e.g. /circles/:id/members
  handler: Handler;
  /** requests per minute per IP for this route (default 120) */
  rateLimit?: number;
}

/* ---------------- Rate limiting ----------------
 * In-memory sliding window per function instance. Good enough to blunt
 * brute force on a single instance; for multi-region scale, swap the
 * store for Upstash Redis (documented in SECURITY.md).
 */
const buckets = new Map<string, number[]>();
export function rateLimited(key: string, limit: number, windowMs = 60_000, now = Date.now()): boolean {
  const arr = (buckets.get(key) ?? []).filter((t) => t > now - windowMs);
  if (arr.length >= limit) {
    buckets.set(key, arr);
    return true;
  }
  arr.push(now);
  buckets.set(key, arr);
  if (buckets.size > 50_000) buckets.clear();
  return false;
}

export function matchRoute(routes: RouteDef[], method: string, path: string): { route: RouteDef; params: Record<string, string> } | { route: null; allowed: string[] } {
  const segs = path.split("/").filter(Boolean);
  const allowed: string[] = [];
  for (const r of routes) {
    const rs = r.path.split("/").filter(Boolean);
    if (rs.length !== segs.length) continue;
    const params: Record<string, string> = {};
    let ok = true;
    for (let i = 0; i < rs.length; i++) {
      if (rs[i]!.startsWith(":")) params[rs[i]!.slice(1)] = decodeURIComponent(segs[i]!);
      else if (rs[i] !== segs[i]) { ok = false; break; }
    }
    if (!ok) continue;
    if (r.method === method) return { route: r, params };
    allowed.push(r.method);
  }
  return { route: null, allowed };
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store", ...headers } });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function dispatch(routes: RouteDef[], req: Request, prefix = "/api"): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.startsWith(prefix) ? url.pathname.slice(prefix.length) : url.pathname;
  const m = matchRoute(routes, req.method, path);
  if (!m.route) {
    return m.allowed.length ? json(405, { ok: false, error: { code: "method_not_allowed", message: "Method not allowed" } }, { allow: m.allowed.join(", ") })
      : json(404, { ok: false, error: { code: "not_found", message: "No such endpoint" } });
  }
  // Path params named *id must be UUIDs — rejects junk before it hits the DB.
  for (const [k, v] of Object.entries(m.params)) {
    if ((k === "id" || k.endsWith("Id")) && !UUID.test(v)) return json(404, { ok: false, error: { code: "not_found", message: "Not found" } });
  }
  const d = getDeps();
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? req.headers.get("x-real-ip");
  const limit = m.route.rateLimit ?? 120;
  if (rateLimited(`${m.route.method} ${m.route.path}|${ip ?? "?"}`, limit)) {
    return json(429, { ok: false, error: { code: "rate_limited", message: "Too many requests. Slow down and try again shortly." } }, { "retry-after": "60" });
  }
  // CSRF: browser requests with a body must be same-origin (API uses bearer tokens, but be strict anyway).
  const origin = req.headers.get("origin");
  if (origin && req.method !== "GET" && process.env.APP_URL && !origin.startsWith(process.env.APP_URL) && !origin.startsWith("http://localhost")) {
    return json(403, { ok: false, error: { code: "bad_origin", message: "Cross-origin request blocked" } });
  }
  let cachedUser: AuthContext | null = null;
  let cachedBody: unknown;
  const ctx: RequestCtx = {
    req, params: m.params, query: url.searchParams, ip, ipHash: hashIp(ip, d.cfg.ipSalt), deps: d,
    body: async () => {
      if (cachedBody !== undefined) return cachedBody;
      const len = Number(req.headers.get("content-length") ?? 0);
      if (len > 1_000_000) throw new AppError(413, "too_large", "Request body too large");
      const text = await req.text();
      if (text.length > 1_000_000) throw new AppError(413, "too_large", "Request body too large");
      try { cachedBody = text ? JSON.parse(text) : {}; } catch { throw new AppError(400, "bad_json", "Body must be JSON"); }
      return cachedBody;
    },
    user: async () => {
      if (cachedUser) return cachedUser;
      const h = req.headers.get("authorization");
      if (!h?.startsWith("Bearer ")) throw new AppError(401, "unauthorized", "Sign in required");
      return (cachedUser = await auth.authenticate(d.db(), d.cfg, h));
    },
  };
  try {
    const data = await m.route.handler(ctx);
    if (data instanceof Response) return data;
    return json(200, { ok: true, data });
  } catch (e) {
    if (e instanceof AppError) return json(e.status, { ok: false, error: { code: e.code, message: e.message, details: e.details } });
    if (e && typeof e === "object" && "issues" in e) return json(422, { ok: false, error: { code: "validation_error", message: "Some fields are invalid" } });
    console.error(`[api] ${req.method} ${path}`, e);
    return json(500, { ok: false, error: { code: "server_error", message: "Something went wrong on our side." } });
  }
}
