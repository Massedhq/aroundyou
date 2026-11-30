import { and, desc, eq, inArray, isNull, ne } from "drizzle-orm";
import type { Db } from "@around-you/database";
import { lat, lng, tables as t } from "@around-you/database";
import {
  classifyMotion, evaluateGeofences, filterSample, haversineMeters, resolveSpeed, shouldPersistHistory, type GeofenceState,
} from "@around-you/location-engine";
import { lowBatteryAlert } from "@around-you/safety-engine";
import { geofenceInput, locationBatchInput, type LocationSample } from "@around-you/shared-types";
import { z } from "zod";
import { forbidden, notFound, parse, type AuthContext } from "./core";
import { notify, type RealtimePublisher, noopPublisher } from "./notify-service";
import { canCircle } from "@around-you/authentication";
import type { PushProvider } from "@around-you/notifications";

const TRIP_START_MPS = 7;
const TRIP_END_IDLE_MS = 5 * 60_000;

/**
 * Ingest a batch from one device (live or flushed offline queue).
 * Writes: 1 UPSERT for current position, thinned history inserts,
 * geofence transitions. Everything else is derived on read.
 */
export async function ingestLocations(db: Db, ctx: AuthContext, input: unknown, opts: { push?: PushProvider | null; rt?: RealtimePublisher } = {}) {
  const { deviceId, samples } = parse(locationBatchInput, input);
  const [device] = await db.select().from(t.devices).where(and(eq(t.devices.id, deviceId), eq(t.devices.userId, ctx.userId), isNull(t.devices.revokedAt))).limit(1);
  if (!device) throw forbidden("This device isn't registered to your account.");
  const rt = opts.rt ?? noopPublisher;

  const sorted = [...samples].sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt));
  const [current] = await db.select({ lat: lat(t.locationUpdates.point), lng: lng(t.locationUpdates.point), accuracy: t.locationUpdates.accuracyM, recordedAt: t.locationUpdates.recordedAt, battery: t.locationUpdates.battery, heading: t.locationUpdates.heading })
    .from(t.locationUpdates).where(eq(t.locationUpdates.userId, ctx.userId)).limit(1);
  let prev: LocationSample | null = current
    ? { lat: Number(current.lat), lng: Number(current.lng), accuracy: current.accuracy, speed: null, heading: current.heading, altitude: null, recordedAt: current.recordedAt.toISOString(), battery: current.battery, isCharging: null, motion: "unknown" }
    : null;
  const prevBattery = current?.battery ?? null;
  const [lastHist] = await db.select({ lat: lat(t.locationHistory.point), lng: lng(t.locationHistory.point), recordedAt: t.locationHistory.recordedAt, heading: t.locationHistory.heading })
    .from(t.locationHistory).where(eq(t.locationHistory.userId, ctx.userId)).orderBy(desc(t.locationHistory.recordedAt)).limit(1);
  let lastPersisted = lastHist ? { lat: Number(lastHist.lat), lng: Number(lastHist.lng), recordedAt: lastHist.recordedAt.toISOString(), heading: lastHist.heading } : null;

  // Open trip?
  let [trip] = await db.select().from(t.trips).where(and(eq(t.trips.userId, ctx.userId), isNull(t.trips.endedAt))).orderBy(desc(t.trips.startedAt)).limit(1);
  let lastMovingAt = trip ? Date.now() : 0;

  const accepted: Array<LocationSample & { speedMps: number | null; speedSource: string; motionResolved: string }> = [];
  const rejected: Record<string, number> = {};
  const historyRows: Array<typeof t.locationHistory.$inferInsert> = [];

  for (const s of sorted) {
    if (prev && Date.parse(s.recordedAt) <= Date.parse(prev.recordedAt)) { rejected.stale_order = (rejected.stale_order ?? 0) + 1; continue; }
    const verdict = filterSample(prev, s);
    if (!verdict.accept) { rejected[verdict.reason] = (rejected[verdict.reason] ?? 0) + 1; continue; }
    const sp = resolveSpeed(prev, s);
    const motion = classifyMotion(sp.mps, s.motion);
    const enriched = { ...s, speedMps: sp.mps, speedSource: sp.source, motionResolved: motion };
    accepted.push(enriched);

    // Trip segmentation
    if (sp.mps !== null && sp.mps >= TRIP_START_MPS) {
      lastMovingAt = Date.parse(s.recordedAt);
      if (!trip) {
        [trip] = await db.insert(t.trips).values({ userId: ctx.userId, startedAt: new Date(s.recordedAt), startPoint: s, mode: "driving" }).returning();
      } else {
        const add = prev ? haversineMeters(prev, s) : 0;
        trip = { ...trip, distanceM: trip.distanceM + add, maxSpeedMps: Math.max(trip.maxSpeedMps ?? 0, sp.mps) };
      }
    } else if (trip && lastMovingAt && Date.parse(s.recordedAt) - lastMovingAt > TRIP_END_IDLE_MS) {
      await db.update(t.trips).set({ endedAt: new Date(s.recordedAt), endPoint: s, distanceM: trip.distanceM, maxSpeedMps: trip.maxSpeedMps }).where(eq(t.trips.id, trip.id));
      trip = undefined;
    }

    if (shouldPersistHistory(lastPersisted, s)) {
      historyRows.push({ userId: ctx.userId, tripId: trip?.id ?? null, point: s, accuracyM: s.accuracy, speedMps: sp.mps, heading: s.heading, motion, recordedAt: new Date(s.recordedAt) });
      lastPersisted = { lat: s.lat, lng: s.lng, recordedAt: s.recordedAt, heading: s.heading };
    }
    prev = s;
  }
  if (trip) await db.update(t.trips).set({ distanceM: trip.distanceM, maxSpeedMps: trip.maxSpeedMps }).where(eq(t.trips.id, trip.id));
  if (historyRows.length) await db.insert(t.locationHistory).values(historyRows);

  const last = accepted.at(-1);
  if (last) {
    const vals = {
      deviceId, point: { lat: last.lat, lng: last.lng }, accuracyM: last.accuracy, speedMps: last.speedMps, speedSource: last.speedSource,
      heading: last.heading, motion: last.motionResolved as never, battery: last.battery, isCharging: last.isCharging,
      recordedAt: new Date(last.recordedAt), receivedAt: new Date(),
    };
    await db.insert(t.locationUpdates).values({ userId: ctx.userId, ...vals }).onConflictDoUpdate({ target: t.locationUpdates.userId, set: vals });
    await db.update(t.devices).set({ lastSeenAt: new Date() }).where(eq(t.devices.id, deviceId));
    await processGeofences(db, ctx.userId, accepted, opts.push ?? null, rt);
    if (last.battery !== null && lowBatteryAlert(prevBattery, last.battery)) {
      const viewers = await viewersWho(db, ctx.userId, (s) => s.shareBattery);
      const [me] = await db.select({ n: t.userProfiles.displayName }).from(t.userProfiles).where(eq(t.userProfiles.userId, ctx.userId));
      await notify(db, { userIds: viewers, type: "low_battery", title: "Low battery", body: `${me?.n ?? "A member"}'s phone is at ${Math.round(last.battery * 100)}%. Location may stop updating.`, scopes: { person: ctx.userId }, dedupeKey: `lowbat:${ctx.userId}` }, opts.push ?? null, rt);
    }
    // Fan out to circle members who are allowed to see this user live.
    for (const v of await viewersWho(db, ctx.userId, () => true)) await rt.publish(v, { kind: "location", payload: { userId: ctx.userId } });
  }
  return { accepted: accepted.length, rejected, historyWritten: historyRows.length, tripId: trip?.id ?? null };
}

/** Users who share an active circle with `subjectId` where the subject is actively sharing. */
async function viewersWho(db: Db, subjectId: string, pred: (s: typeof t.sharingPermissions.$inferSelect) => boolean): Promise<string[]> {
  const sharing = (await db.select().from(t.sharingPermissions).where(and(eq(t.sharingPermissions.userId, subjectId), ne(t.sharingPermissions.precision, "paused"))))
    .filter((s) => (!s.expiresAt || s.expiresAt > new Date()) && pred(s));
  if (!sharing.length) return [];
  const mine = await db.select({ c: t.circleMemberships.circleId }).from(t.circleMemberships)
    .where(and(eq(t.circleMemberships.userId, subjectId), eq(t.circleMemberships.status, "active"), inArray(t.circleMemberships.circleId, sharing.map((s) => s.circleId))));
  if (!mine.length) return [];
  const members = await db.select({ u: t.circleMemberships.userId }).from(t.circleMemberships)
    .where(and(inArray(t.circleMemberships.circleId, mine.map((m) => m.c)), eq(t.circleMemberships.status, "active"), ne(t.circleMemberships.userId, subjectId)));
  const blocks = await db.select().from(t.userBlocks).where(eq(t.userBlocks.blockerId, subjectId));
  return [...new Set(members.map((m) => m.u))].filter((u) => !blocks.some((b) => b.blockedId === u));
}

async function processGeofences(db: Db, userId: string, samples: LocationSample[], push: PushProvider | null, rt: RealtimePublisher) {
  // Only circles where the user is actively sharing — paused sharing means no arrival/departure alerts either.
  const sharingCircles = (await db.select().from(t.sharingPermissions).where(and(eq(t.sharingPermissions.userId, userId), ne(t.sharingPermissions.precision, "paused"))))
    .filter((s) => !s.expiresAt || s.expiresAt > new Date()).map((s) => s.circleId);
  if (!sharingCircles.length) return;
  const fences = await db.select({ id: t.geofences.id, circleId: t.geofences.circleId, name: t.geofences.name, lat: lat(t.geofences.center), lng: lng(t.geofences.center), radiusM: t.geofences.radiusM, arrive: t.geofences.notifyOnArrive, leave: t.geofences.notifyOnLeave })
    .from(t.geofences).where(inArray(t.geofences.circleId, sharingCircles));
  if (!fences.length) return;
  const stored = await db.select().from(t.geofenceStates).where(and(eq(t.geofenceStates.userId, userId), inArray(t.geofenceStates.geofenceId, fences.map((f) => f.id))));
  let state: Record<string, GeofenceState> = Object.fromEntries(stored.map((s) => [s.geofenceId, s.state as GeofenceState]));
  const defs = fences.map((f) => ({ id: f.id, center: { lat: Number(f.lat), lng: Number(f.lng) }, radiusMeters: f.radiusM }));
  const [me] = await db.select({ n: t.userProfiles.displayName }).from(t.userProfiles).where(eq(t.userProfiles.userId, userId));
  for (const s of samples) {
    const r = evaluateGeofences(defs, state, s);
    state = r.state;
    for (const tr of r.transitions) {
      const f = fences.find((x) => x.id === tr.geofenceId)!;
      await db.insert(t.geofenceEvents).values({ geofenceId: f.id, userId, kind: tr.kind, occurredAt: new Date(s.recordedAt) });
      if ((tr.kind === "arrive" && f.arrive) || (tr.kind === "leave" && f.leave)) {
        const members = await db.select({ u: t.circleMemberships.userId }).from(t.circleMemberships).where(and(eq(t.circleMemberships.circleId, f.circleId), eq(t.circleMemberships.status, "active"), ne(t.circleMemberships.userId, userId)));
        await notify(db, {
          userIds: members.map((m) => m.u), type: tr.kind === "arrive" ? "arrival" : "departure",
          title: tr.kind === "arrive" ? `Arrived at ${f.name}` : `Left ${f.name}`,
          body: `${me?.n ?? "A member"} ${tr.kind === "arrive" ? "arrived at" : "left"} ${f.name}.`,
          scopes: { person: userId, circle: f.circleId }, data: { geofenceId: f.id, userId },
        }, push, rt);
      }
    }
  }
  for (const [geofenceId, st] of Object.entries(state)) {
    if (st === "unknown") continue;
    await db.insert(t.geofenceStates).values({ geofenceId, userId, state: st }).onConflictDoUpdate({ target: [t.geofenceStates.geofenceId, t.geofenceStates.userId], set: { state: st, updatedAt: new Date() } });
  }
}

/* ---------------- Geofences & places ---------------- */

export async function createGeofence(db: Db, ctx: AuthContext, input: unknown) {
  const d = parse(geofenceInput, input);
  const [m] = await db.select().from(t.circleMemberships).where(and(eq(t.circleMemberships.circleId, d.circleId), eq(t.circleMemberships.userId, ctx.userId), eq(t.circleMemberships.status, "active")));
  if (!canCircle(m?.role, "create_geofence")) throw forbidden();
  const [g] = await db.insert(t.geofences).values({ circleId: d.circleId, createdBy: ctx.userId, name: d.name, center: d.center, radiusM: d.radiusMeters, notifyOnArrive: d.notifyOnArrive, notifyOnLeave: d.notifyOnLeave }).returning({ id: t.geofences.id });
  return g!;
}

export async function listGeofences(db: Db, ctx: AuthContext, circleId: string) {
  const [m] = await db.select().from(t.circleMemberships).where(and(eq(t.circleMemberships.circleId, circleId), eq(t.circleMemberships.userId, ctx.userId), eq(t.circleMemberships.status, "active")));
  if (!m) throw notFound("Circle");
  return db.select({ id: t.geofences.id, name: t.geofences.name, lat: lat(t.geofences.center), lng: lng(t.geofences.center), radiusM: t.geofences.radiusM, notifyOnArrive: t.geofences.notifyOnArrive, notifyOnLeave: t.geofences.notifyOnLeave })
    .from(t.geofences).where(eq(t.geofences.circleId, circleId));
}

export async function deleteGeofence(db: Db, ctx: AuthContext, id: string) {
  const [g] = await db.select().from(t.geofences).where(eq(t.geofences.id, id));
  if (!g) throw notFound("Place alert");
  const [m] = await db.select().from(t.circleMemberships).where(and(eq(t.circleMemberships.circleId, g.circleId), eq(t.circleMemberships.userId, ctx.userId), eq(t.circleMemberships.status, "active")));
  if (!m || (g.createdBy !== ctx.userId && !canCircle(m.role, "remove_member"))) throw forbidden();
  await db.delete(t.geofences).where(eq(t.geofences.id, id));
  return { deleted: true };
}

const placeInput = z.object({ label: z.string().trim().min(1).max(60), kind: z.enum(["home", "work", "school", "favorite", "marker", "recent"]), lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180), address: z.string().max(200).optional() });

export async function savePlace(db: Db, ctx: AuthContext, input: unknown) {
  const d = parse(placeInput, input);
  const [p] = await db.insert(t.savedPlaces).values({ userId: ctx.userId, label: d.label, kind: d.kind, point: { lat: d.lat, lng: d.lng }, address: d.address ?? null }).returning({ id: t.savedPlaces.id });
  return p!;
}
export async function listPlaces(db: Db, ctx: AuthContext) {
  return db.select({ id: t.savedPlaces.id, label: t.savedPlaces.label, kind: t.savedPlaces.kind, lat: lat(t.savedPlaces.point), lng: lng(t.savedPlaces.point), address: t.savedPlaces.address })
    .from(t.savedPlaces).where(eq(t.savedPlaces.userId, ctx.userId)).orderBy(desc(t.savedPlaces.createdAt));
}
export async function deletePlace(db: Db, ctx: AuthContext, id: string) {
  const r = await db.delete(t.savedPlaces).where(and(eq(t.savedPlaces.id, id), eq(t.savedPlaces.userId, ctx.userId))).returning({ id: t.savedPlaces.id });
  if (!r.length) throw notFound("Place");
  return { deleted: true };
}

export async function myTrips(db: Db, ctx: AuthContext) {
  return db.select({ id: t.trips.id, startedAt: t.trips.startedAt, endedAt: t.trips.endedAt, distanceM: t.trips.distanceM, maxSpeedMps: t.trips.maxSpeedMps, mode: t.trips.mode })
    .from(t.trips).where(eq(t.trips.userId, ctx.userId)).orderBy(desc(t.trips.startedAt)).limit(50);
}
