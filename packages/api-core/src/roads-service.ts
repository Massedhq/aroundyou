import { and, eq, gt, inArray, sql } from "drizzle-orm";
import type { Db } from "@around-you/database";
import { distanceTo, lat, lng, tables as t, withinMeters } from "@around-you/database";
import {
  POLICE_DISCLAIMER, TrafficRegistry, WzdxProvider, allowFreeText, computeExpiry, confidence, confidenceLabel, extendOnConfirm,
  findDuplicate, gateReport, reporterTrust, requestRoute, shouldAutoRemove, type StoredReport,
} from "@around-you/navigation-engine";
import { roadReportInput, roadReportVote, routeRequestInput } from "@around-you/shared-types";

/** Query-string coordinates arrive as strings. */
const latLng = z.object({ lat: z.coerce.number().min(-90).max(90), lng: z.coerce.number().min(-180).max(180) });
import { z } from "zod";
import { AppError, notFound, parse, type AuthContext, type Config } from "./core";

async function reporterHistory(db: Db, userId: string) {
  const [r] = await db.select({
    hour: sql<number>`count(*) filter (where ${t.roadReports.createdAt} > now() - interval '1 hour')::int`,
    day: sql<number>`count(*) filter (where ${t.roadReports.createdAt} > now() - interval '1 day')::int`,
    total: sql<number>`count(*)::int`,
    removed: sql<number>`count(*) filter (where ${t.roadReports.status} = 'removed')::int`,
  }).from(t.roadReports).where(eq(t.roadReports.reporterId, userId));
  const [u] = await db.select({ createdAt: t.users.createdAt }).from(t.users).where(eq(t.users.id, userId));
  return {
    reportsLastHour: r?.hour ?? 0, reportsLastDay: r?.day ?? 0,
    removedRatio: r && r.total > 0 ? r.removed / r.total : 0,
    accountAgeDays: u ? (Date.now() - u.createdAt.getTime()) / 86_400_000 : 0,
  };
}

function rowToStored(r: { id: string; type: string; lat: number; lng: number; createdAt: Date; expiresAt: Date; confirmations: number; rejections: number; reporterTrust: number; status: string }): StoredReport {
  return { id: r.id, type: r.type as StoredReport["type"], location: { lat: Number(r.lat), lng: Number(r.lng) }, createdAt: r.createdAt.toISOString(), expiresAt: r.expiresAt.toISOString(), confirmations: r.confirmations, rejections: r.rejections, reporterTrust: r.reporterTrust, status: r.status === "active" ? "active" : "removed" };
}

const cols = { id: t.roadReports.id, type: t.roadReports.type, lat: lat(t.roadReports.point), lng: lng(t.roadReports.point), createdAt: t.roadReports.createdAt, expiresAt: t.roadReports.expiresAt, confirmations: t.roadReports.confirmations, rejections: t.roadReports.rejections, reporterTrust: t.roadReports.reporterTrust, status: t.roadReports.status, note: t.roadReports.note };

export async function createRoadReport(db: Db, ctx: AuthContext, input: unknown, passengerMode = false) {
  const d = parse(roadReportInput, input);
  if (d.note && !allowFreeText(d.reporterSpeedMps ?? null, passengerMode)) {
    throw new AppError(400, "driving", "Notes are disabled while driving. Use one-tap reports, or turn on passenger mode.");
  }
  const h = await reporterHistory(db, ctx.userId);
  const gate = gateReport(h);
  if (!gate.allowed) throw new AppError(429, gate.reason, gate.reason === "rate_limited" ? "You've sent a lot of reports. Try again later." : "Reporting is temporarily limited for this account.");
  const now = new Date();
  const nearby = await db.select(cols).from(t.roadReports)
    .where(and(eq(t.roadReports.type, d.type), eq(t.roadReports.status, "active"), gt(t.roadReports.expiresAt, now), withinMeters(t.roadReports.point, d.location, 1000)));
  const dup = findDuplicate(nearby.map(rowToStored), d, now);
  if (dup) {
    await voteReport(db, ctx, { reportId: dup.id, vote: "still_there" });
    return { id: dup.id, merged: true };
  }
  const [r] = await db.insert(t.roadReports).values({
    reporterId: ctx.userId, type: d.type, point: d.location, heading: d.heading ?? null, note: d.note ?? null,
    status: gate.requiresModeration ? "pending_moderation" : "active", reporterTrust: reporterTrust(h), expiresAt: computeExpiry(d.type, now),
  }).returning({ id: t.roadReports.id, status: t.roadReports.status });
  return { id: r!.id, merged: false, status: r!.status };
}

export async function voteReport(db: Db, ctx: AuthContext, input: unknown) {
  const d = parse(roadReportVote, input);
  const [row] = await db.select(cols).from(t.roadReports).where(eq(t.roadReports.id, d.reportId));
  if (!row) throw notFound("Report");
  const existing = await db.select().from(t.roadReportConfirmations).where(and(eq(t.roadReportConfirmations.reportId, d.reportId), eq(t.roadReportConfirmations.userId, ctx.userId)));
  if (existing.length) return { counted: false };
  await db.insert(t.roadReportConfirmations).values({ reportId: d.reportId, userId: ctx.userId, vote: d.vote });
  const s = rowToStored(row);
  if (d.vote === "still_there") {
    await db.update(t.roadReports).set({ confirmations: row.confirmations + 1, expiresAt: new Date(extendOnConfirm(s, new Date())) }).where(eq(t.roadReports.id, row.id));
  } else {
    const next = { ...s, rejections: s.rejections + 1 };
    await db.update(t.roadReports).set({ rejections: next.rejections, status: shouldAutoRemove(next) ? "removed" : row.status }).where(eq(t.roadReports.id, row.id));
  }
  return { counted: true };
}

export async function nearbyReports(db: Db, q: unknown) {
  const d = parse(latLng.extend({ radiusM: z.coerce.number().min(100).max(50_000).default(10_000) }), q);
  const now = new Date();
  const rows = await db.select({ ...cols, distanceM: distanceTo(t.roadReports.point, d) }).from(t.roadReports)
    .where(and(eq(t.roadReports.status, "active"), gt(t.roadReports.expiresAt, now), withinMeters(t.roadReports.point, d, d.radiusM)))
    .orderBy(distanceTo(t.roadReports.point, d)).limit(200);
  return rows.map((r) => {
    const c = confidence(rowToStored(r), now);
    return {
      id: r.id, type: r.type, lat: Number(r.lat), lng: Number(r.lng), distanceM: Math.round(Number(r.distanceM)), note: r.note,
      createdAt: r.createdAt.toISOString(), expiresAt: r.expiresAt.toISOString(), confirmations: r.confirmations,
      confidence: confidenceLabel(c), source: "community" as const,
      disclaimer: r.type === "police" ? POLICE_DISCLAIMER : undefined,
    };
  });
}

/* ---------------- Routing ---------------- */

export async function route(cfg: Config, input: unknown) {
  const d = parse(routeRequestInput, input);
  try {
    const routes = await requestRoute(cfg.routingUrl ?? "", d);
    return { routes, trafficAware: false, note: "Times use typical road speeds. Live traffic speeds are not included." };
  } catch (e) {
    throw new AppError(503, "routing_unavailable", `Routing is unavailable: ${(e as Error).message}`);
  }
}

/* ---------------- Official traffic sources ---------------- */

export function trafficRegistryFromEnv(env = process.env) {
  const reg = new TrafficRegistry();
  // Example: TXDOT_WZDX_FEED_URL — verify licence terms before enabling in production.
  reg.register(new WzdxProvider("wzdx_primary", "State DOT work zones (WZDx)", env.WZDX_FEED_URL, env.WZDX_ATTRIBUTION ?? "State DOT", env.WZDX_LICENCE_NOTE ?? "See TRAFFIC_DATA_SOURCES.md"));
  return reg;
}

export async function syncTrafficEvents(db: Db, reg: TrafficRegistry, bbox: { south: number; west: number; north: number; east: number }) {
  const { events, errors } = await reg.events(bbox);
  for (const e of events) {
    await db.insert(t.trafficEvents).values({ sourceId: e.sourceId, externalId: e.externalId, kind: e.kind, description: e.description, severity: e.severity, point: e.location, startsAt: e.startsAt ? new Date(e.startsAt) : null, endsAt: e.endsAt ? new Date(e.endsAt) : null, updatedAt: new Date(e.updatedAt) })
      .onConflictDoUpdate({ target: [t.trafficEvents.sourceId, t.trafficEvents.externalId], set: { description: e.description, severity: e.severity, endsAt: e.endsAt ? new Date(e.endsAt) : null, updatedAt: new Date(e.updatedAt) } });
  }
  return { upserted: events.length, errors, liveFlowAvailable: reg.hasLiveFlow() };
}

export async function nearbyTraffic(db: Db, q: unknown) {
  const d = parse(latLng.extend({ radiusM: z.coerce.number().min(100).max(50_000).default(15_000) }), q);
  return db.select({ id: t.trafficEvents.id, sourceId: t.trafficEvents.sourceId, kind: t.trafficEvents.kind, description: t.trafficEvents.description, severity: t.trafficEvents.severity, lat: lat(t.trafficEvents.point), lng: lng(t.trafficEvents.point), endsAt: t.trafficEvents.endsAt })
    .from(t.trafficEvents).where(and(withinMeters(t.trafficEvents.point, d, d.radiusM), sql`(${t.trafficEvents.endsAt} is null or ${t.trafficEvents.endsAt} > now())`)).limit(200);
}

export async function moderateReport(db: Db, ids: string[], action: "approve" | "remove") {
  if (!ids.length) return { updated: 0 };
  const r = await db.update(t.roadReports).set({ status: action === "approve" ? "active" : "removed" }).where(inArray(t.roadReports.id, ids)).returning({ id: t.roadReports.id });
  return { updated: r.length };
}

/* ---------------- Geocoding (Photon-compatible) ----------------
 * Set GEOCODER_URL to a self-hosted Photon (recommended) or a provider
 * whose terms allow app use. Public Nominatim/Photon instances are for
 * light use only — don't point production traffic at them.
 */
export async function geocode(q: unknown, near?: { lat: number; lng: number }, fetchImpl: typeof fetch = fetch) {
  const query = z.string().trim().min(2).max(200).parse(q);
  const base = process.env.GEOCODER_URL;
  if (!base) throw new AppError(503, "geocoder_unavailable", "Address search isn't configured on this server yet.");
  const url = new URL("/api", base);
  url.searchParams.set("q", query);
  url.searchParams.set("limit", "8");
  if (near) { url.searchParams.set("lat", String(near.lat)); url.searchParams.set("lon", String(near.lng)); }
  const r = await fetchImpl(url, { headers: { "user-agent": "AroundYou/0.1 (+https://aroundyou.example)" }, signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new AppError(502, "geocoder_error", "Address search failed. Try again.");
  const j = (await r.json()) as { features: Array<{ geometry: { coordinates: [number, number] }; properties: Record<string, string> }> };
  return j.features.map((f) => {
    const p = f.properties;
    return { name: p.name ?? p.street ?? "Unnamed", address: [p.housenumber && p.street ? `${p.housenumber} ${p.street}` : p.street, p.city, p.state].filter(Boolean).join(", "), lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], kind: p.osm_value ?? null };
  });
}
