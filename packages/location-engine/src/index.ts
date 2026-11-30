/**
 * Platform-agnostic location logic shared by the native mobile app,
 * the API (server-side validation) and the realtime service.
 * Nothing here touches device APIs — those live in apps/mobile.
 */
import type { LatLng, LocationFreshness, LocationSample, MotionState } from "@around-you/shared-types";

const EARTH_RADIUS_M = 6_371_008.8;
const toRad = (d: number) => (d * Math.PI) / 180;

/** Great-circle distance in meters. */
export function haversineMeters(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const mpsToMph = (mps: number) => mps * 2.236936;
export const mpsToKph = (mps: number) => mps * 3.6;

/* ------------------------------------------------------------------ */
/* Accuracy filtering                                                  */
/* ------------------------------------------------------------------ */

export interface FilterOptions {
  /** Reject fixes worse than this horizontal accuracy (m). */
  maxAccuracyM: number;
  /** Reject implied speeds above this (m/s) — ~ 300 km/h. */
  maxPlausibleSpeedMps: number;
}
export const DEFAULT_FILTER: FilterOptions = { maxAccuracyM: 150, maxPlausibleSpeedMps: 85 };

export type FilterVerdict = { accept: true } | { accept: false; reason: "low_accuracy" | "teleport" | "stale_order" };

export function filterSample(
  prev: LocationSample | null,
  next: LocationSample,
  opts: FilterOptions = DEFAULT_FILTER,
): FilterVerdict {
  if (next.accuracy > opts.maxAccuracyM) return { accept: false, reason: "low_accuracy" };
  if (!prev) return { accept: true };
  const dt = (Date.parse(next.recordedAt) - Date.parse(prev.recordedAt)) / 1000;
  if (dt <= 0) return { accept: false, reason: "stale_order" };
  const d = haversineMeters(prev, next);
  // Allow for the combined accuracy radius before calling something a teleport.
  const effective = Math.max(0, d - prev.accuracy - next.accuracy);
  if (effective / dt > opts.maxPlausibleSpeedMps) return { accept: false, reason: "teleport" };
  return { accept: true };
}

/* ------------------------------------------------------------------ */
/* Speed                                                               */
/* ------------------------------------------------------------------ */

export interface SpeedResult {
  mps: number | null;
  source: "device" | "computed" | "none";
}

/**
 * Prefer device-reported speed when present and the fix is accurate.
 * Otherwise compute from the previous sample, but only when the distance
 * travelled clearly exceeds the combined GPS error (avoids "jitter speed"
 * while parked).
 */
export function resolveSpeed(prev: LocationSample | null, next: LocationSample): SpeedResult {
  if (next.speed !== null && next.speed >= 0 && next.accuracy <= 50) {
    return { mps: next.speed, source: "device" };
  }
  if (!prev) return { mps: null, source: "none" };
  const dt = (Date.parse(next.recordedAt) - Date.parse(prev.recordedAt)) / 1000;
  if (dt <= 0 || dt > 120) return { mps: null, source: "none" };
  const d = haversineMeters(prev, next);
  const noise = prev.accuracy + next.accuracy;
  if (d <= noise) return { mps: 0, source: "computed" };
  return { mps: d / dt, source: "computed" };
}

/* ------------------------------------------------------------------ */
/* Motion state                                                        */
/* ------------------------------------------------------------------ */

/** Classify from speed alone when the OS activity recognizer gives nothing. */
export function classifyMotion(speedMps: number | null, osHint: MotionState = "unknown"): MotionState {
  if (osHint !== "unknown") return osHint;
  if (speedMps === null) return "unknown";
  if (speedMps < 0.5) return "stationary";
  if (speedMps < 2.5) return "walking";
  if (speedMps < 6.5) return "running"; // ambiguous with cycling; OS hint resolves it
  return "driving";
}

/* ------------------------------------------------------------------ */
/* Freshness                                                           */
/* ------------------------------------------------------------------ */

export interface FreshnessOptions {
  liveWithinSec: number;
  delayedWithinSec: number;
  inaccurateAboveM: number;
}
export const DEFAULT_FRESHNESS: FreshnessOptions = {
  liveWithinSec: 120,
  delayedWithinSec: 60 * 60,
  inaccurateAboveM: 100,
};

export function classifyFreshness(
  sample: Pick<LocationSample, "recordedAt" | "accuracy"> | null,
  now: Date = new Date(),
  opts: FreshnessOptions = DEFAULT_FRESHNESS,
): LocationFreshness {
  if (!sample) return "unavailable";
  const ageSec = (now.getTime() - Date.parse(sample.recordedAt)) / 1000;
  if (ageSec > opts.delayedWithinSec) return "unavailable";
  if (sample.accuracy > opts.inaccurateAboveM) return "inaccurate";
  if (ageSec > opts.liveWithinSec) return "delayed";
  return "live";
}

/* ------------------------------------------------------------------ */
/* Adaptive sampling                                                   */
/* ------------------------------------------------------------------ */

export interface SamplingPlan {
  /** Desired time between fixes */
  intervalMs: number;
  /** Minimum movement before the OS delivers an update */
  distanceFilterM: number;
  accuracy: "high" | "balanced" | "low";
}

/**
 * Battery-conscious plan. Navigation always wins; otherwise scale with
 * motion, and back off hard when battery is low and not charging.
 */
export function planSampling(input: {
  motion: MotionState;
  battery: number | null;
  isCharging: boolean | null;
  navigating: boolean;
  sosActive: boolean;
}): SamplingPlan {
  if (input.sosActive) return { intervalMs: 5_000, distanceFilterM: 5, accuracy: "high" };
  if (input.navigating) return { intervalMs: 1_000, distanceFilterM: 3, accuracy: "high" };

  let plan: SamplingPlan;
  switch (input.motion) {
    case "driving":
      plan = { intervalMs: 10_000, distanceFilterM: 50, accuracy: "high" };
      break;
    case "cycling":
    case "running":
      plan = { intervalMs: 20_000, distanceFilterM: 30, accuracy: "balanced" };
      break;
    case "walking":
      plan = { intervalMs: 30_000, distanceFilterM: 25, accuracy: "balanced" };
      break;
    case "stationary":
      plan = { intervalMs: 5 * 60_000, distanceFilterM: 100, accuracy: "low" };
      break;
    default:
      plan = { intervalMs: 60_000, distanceFilterM: 50, accuracy: "balanced" };
  }
  const low = input.battery !== null && input.battery < 0.15 && !input.isCharging;
  if (low) {
    plan = {
      intervalMs: plan.intervalMs * 3,
      distanceFilterM: plan.distanceFilterM * 2,
      accuracy: plan.accuracy === "high" ? "balanced" : "low",
    };
  }
  return plan;
}

/* ------------------------------------------------------------------ */
/* Approximate sharing                                                 */
/* ------------------------------------------------------------------ */

/**
 * Snap to a ~1.1 km grid (2 decimal places) for "approximate" sharing.
 * Deterministic snapping (not random jitter) so repeated updates cannot
 * be averaged back to a precise point.
 */
export function coarsen(p: LatLng, decimals = 2): LatLng {
  const f = 10 ** decimals;
  return { lat: Math.round(p.lat * f) / f, lng: Math.round(p.lng * f) / f };
}

/* ------------------------------------------------------------------ */
/* Geofences                                                           */
/* ------------------------------------------------------------------ */

export interface Geofence {
  id: string;
  center: LatLng;
  radiusMeters: number;
}
export type GeofenceState = "inside" | "outside" | "unknown";
export interface GeofenceTransition {
  geofenceId: string;
  kind: "arrive" | "leave";
}

/**
 * Evaluate transitions with hysteresis so GPS noise at the boundary does
 * not produce arrive/leave spam. A fix only counts if its accuracy radius
 * is smaller than the fence.
 */
export function evaluateGeofences(
  fences: Geofence[],
  previous: Record<string, GeofenceState>,
  sample: Pick<LocationSample, "lat" | "lng" | "accuracy">,
  hysteresisM = 30,
): { state: Record<string, GeofenceState>; transitions: GeofenceTransition[] } {
  const state: Record<string, GeofenceState> = { ...previous };
  const transitions: GeofenceTransition[] = [];
  for (const f of fences) {
    if (sample.accuracy > f.radiusMeters) continue; // not trustworthy enough
    const d = haversineMeters(f.center, sample);
    const prev = previous[f.id] ?? "unknown";
    let next: GeofenceState = prev;
    if (d <= f.radiusMeters - Math.min(hysteresisM, f.radiusMeters / 2)) next = "inside";
    else if (d >= f.radiusMeters + hysteresisM) next = "outside";
    else if (prev === "unknown") next = d <= f.radiusMeters ? "inside" : "outside";
    if (prev !== "unknown" && prev !== next) {
      transitions.push({ geofenceId: f.id, kind: next === "inside" ? "arrive" : "leave" });
    }
    state[f.id] = next;
  }
  return { state, transitions };
}

/* ------------------------------------------------------------------ */
/* Offline queue                                                       */
/* ------------------------------------------------------------------ */

export interface QueueStorage {
  load(): Promise<LocationSample[]>;
  save(samples: LocationSample[]): Promise<void>;
}

/**
 * Persistent FIFO for samples captured while offline. Bounded so a phone
 * offline for days doesn't build an unbounded payload; when full, it
 * thins older entries (keeps every other one) rather than dropping the
 * newest data.
 */
export class OfflineLocationQueue {
  constructor(
    private storage: QueueStorage,
    private maxSize = 2_000,
  ) {}

  async enqueue(sample: LocationSample) {
    let q = await this.storage.load();
    q.push(sample);
    if (q.length > this.maxSize) {
      const half = Math.floor(q.length / 2);
      q = [...q.slice(0, half).filter((_, i) => i % 2 === 0), ...q.slice(half)];
    }
    await this.storage.save(q);
  }

  async size() {
    return (await this.storage.load()).length;
  }

  /** Drain in batches; a batch is only removed after `send` resolves. */
  async flush(send: (batch: LocationSample[]) => Promise<void>, batchSize = 200): Promise<number> {
    let sent = 0;
    for (;;) {
      const q = await this.storage.load();
      if (q.length === 0) return sent;
      const batch = q.slice(0, batchSize);
      await send(batch); // throws on network failure → remaining data kept
      await this.storage.save(q.slice(batch.length));
      sent += batch.length;
    }
  }
}

export function memoryQueueStorage(): QueueStorage {
  let data: LocationSample[] = [];
  return {
    load: async () => [...data],
    save: async (s) => {
      data = [...s];
    },
  };
}

/* ------------------------------------------------------------------ */
/* Server-side write throttling                                        */
/* ------------------------------------------------------------------ */

/**
 * Decide whether a sample should be persisted to location history, to
 * avoid excessive DB writes: always the latest position is kept in the
 * "current" row; history only gets a point when moved/turned/aged enough.
 */
export function shouldPersistHistory(
  lastPersisted: Pick<LocationSample, "lat" | "lng" | "recordedAt" | "heading"> | null,
  next: Pick<LocationSample, "lat" | "lng" | "recordedAt" | "heading">,
  opts = { minDistanceM: 40, maxIntervalSec: 300, headingChangeDeg: 35 },
): boolean {
  if (!lastPersisted) return true;
  const dt = (Date.parse(next.recordedAt) - Date.parse(lastPersisted.recordedAt)) / 1000;
  if (dt >= opts.maxIntervalSec) return true;
  if (haversineMeters(lastPersisted, next) >= opts.minDistanceM) return true;
  if (lastPersisted.heading !== null && next.heading !== null) {
    const diff = Math.abs(((next.heading - lastPersisted.heading + 540) % 360) - 180);
    if (diff >= opts.headingChangeDeg) return true;
  }
  return false;
}

/** Simple ETA when no routing engine is available: straight-line at current speed. Labeled as estimate in UI. */
export function naiveEtaSeconds(from: LatLng, to: LatLng, speedMps: number | null): number | null {
  if (!speedMps || speedMps < 1) return null;
  return Math.round(haversineMeters(from, to) / speedMps);
}
