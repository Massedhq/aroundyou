import type { LatLng, RouteRequestInput } from "@around-you/shared-types";

/**
 * Client for a self-hosted Valhalla routing engine (services/routing).
 * Valhalla uses OSM data. It has NO live traffic by default, so routes
 * are labelled "typical-speed estimate" unless a licensed traffic
 * provider has been attached and has data for the area.
 */

export interface Maneuver {
  instruction: string;
  verbalPreTransition: string | null;
  type: number;
  distanceM: number;
  durationS: number;
  beginShapeIndex: number;
  streetNames: string[];
}

export interface RouteOption {
  id: string;
  distanceM: number;
  durationS: number;
  hasToll: boolean;
  hasHighway: boolean;
  shape: LatLng[];
  maneuvers: Maneuver[];
  trafficAware: false; // flipped only by a TrafficProvider overlay
  summaryLabel: string;
}

export function buildValhallaRequest(req: RouteRequestInput) {
  const locations = [req.origin, ...req.waypoints, req.destination].map((p, i, arr) => ({
    lat: p.lat,
    lon: p.lng,
    type: i === 0 || i === arr.length - 1 ? "break" : "through",
  }));
  return {
    locations,
    costing: req.costing,
    costing_options: {
      [req.costing]: {
        use_tolls: req.avoidTolls ? 0 : 0.5,
        use_highways: req.avoidHighways ? 0 : 1,
      },
    },
    alternates: req.alternates,
    units: "kilometers",
    language: "en-US",
    directions_options: { units: "kilometers" },
  };
}

/** Decode Valhalla's polyline6 encoding. */
export function decodePolyline6(str: string): LatLng[] {
  const coords: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;
  const factor = 1e6;
  while (index < str.length) {
    for (const which of [0, 1] as const) {
      let result = 0;
      let shift = 0;
      let byte: number;
      do {
        byte = str.charCodeAt(index++) - 63;
        result |= (byte & 0x1f) << shift;
        shift += 5;
      } while (byte >= 0x20);
      const delta = result & 1 ? ~(result >> 1) : result >> 1;
      if (which === 0) lat += delta;
      else lng += delta;
    }
    coords.push({ lat: lat / factor, lng: lng / factor });
  }
  return coords;
}

/** Encode (used by tests and by the offline route cache). */
export function encodePolyline6(points: LatLng[]): string {
  let out = "";
  let pLat = 0;
  let pLng = 0;
  const enc = (v: number) => {
    let n = v < 0 ? ~(v << 1) : v << 1;
    let s = "";
    while (n >= 0x20) {
      s += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
      n >>= 5;
    }
    return s + String.fromCharCode(n + 63);
  };
  for (const p of points) {
    const lat = Math.round(p.lat * 1e6);
    const lng = Math.round(p.lng * 1e6);
    out += enc(lat - pLat) + enc(lng - pLng);
    pLat = lat;
    pLng = lng;
  }
  return out;
}

interface ValhallaTrip {
  summary: { length: number; time: number; has_toll?: boolean; has_highway?: boolean };
  legs: Array<{
    shape: string;
    maneuvers: Array<{
      instruction: string;
      verbal_pre_transition_instruction?: string;
      type: number;
      length: number;
      time: number;
      begin_shape_index: number;
      street_names?: string[];
    }>;
  }>;
}

export function parseValhallaResponse(json: { trip: ValhallaTrip; alternates?: Array<{ trip: ValhallaTrip }> }): RouteOption[] {
  const trips = [json.trip, ...(json.alternates ?? []).map((a) => a.trip)];
  return trips.map((t, i) => {
    const shape: LatLng[] = [];
    const maneuvers: Maneuver[] = [];
    for (const leg of t.legs) {
      const offset = shape.length;
      shape.push(...decodePolyline6(leg.shape));
      for (const m of leg.maneuvers) {
        maneuvers.push({
          instruction: m.instruction,
          verbalPreTransition: m.verbal_pre_transition_instruction ?? null,
          type: m.type,
          distanceM: m.length * 1000,
          durationS: m.time,
          beginShapeIndex: m.begin_shape_index + offset,
          streetNames: m.street_names ?? [],
        });
      }
    }
    return {
      id: `route-${i}`,
      distanceM: t.summary.length * 1000,
      durationS: t.summary.time,
      hasToll: !!t.summary.has_toll,
      hasHighway: !!t.summary.has_highway,
      shape,
      maneuvers,
      trafficAware: false,
      summaryLabel: i === 0 ? "Fastest (typical speeds)" : `Alternative ${i}`,
    };
  });
}

export class RoutingUnavailableError extends Error {}

export async function requestRoute(
  baseUrl: string,
  req: RouteRequestInput,
  fetchImpl: typeof fetch = fetch,
): Promise<RouteOption[]> {
  if (!baseUrl) throw new RoutingUnavailableError("ROUTING_ENGINE_URL is not configured");
  const res = await fetchImpl(`${baseUrl.replace(/\/$/, "")}/route`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(buildValhallaRequest(req)),
  });
  if (!res.ok) throw new RoutingUnavailableError(`Routing engine returned ${res.status}`);
  return parseValhallaResponse((await res.json()) as Parameters<typeof parseValhallaResponse>[0]);
}

/* ------------------------------------------------------------------ */
/* Turn-by-turn progress                                               */
/* ------------------------------------------------------------------ */

import { haversineMeters } from "./geo";

/** Distance from point to segment (m), using a local equirectangular projection. */
export function distanceToSegmentM(p: LatLng, a: LatLng, b: LatLng): number {
  const kx = Math.cos((p.lat * Math.PI) / 180) * 111_320;
  const ky = 110_574;
  const ax = (a.lng - p.lng) * kx, ay = (a.lat - p.lat) * ky;
  const bx = (b.lng - p.lng) * kx, by = (b.lat - p.lat) * ky;
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
  const cx = ax + t * dx, cy = ay + t * dy;
  return Math.sqrt(cx * cx + cy * cy);
}

export interface Progress {
  nearestShapeIndex: number;
  offRouteM: number;
  isOffRoute: boolean;
  remainingM: number;
  nextManeuverIndex: number;
  distanceToNextManeuverM: number;
}

export function trackProgress(route: RouteOption, pos: LatLng, accuracyM: number, fromIndex = 0): Progress {
  let best = fromIndex;
  let bestD = Infinity;
  // Search forward window to avoid snapping to an earlier overlapping segment.
  const end = Math.min(route.shape.length - 1, fromIndex + 400);
  for (let i = Math.max(0, fromIndex - 5); i < end; i++) {
    const d = distanceToSegmentM(pos, route.shape[i]!, route.shape[i + 1]!);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  let remaining = haversineMeters(pos, route.shape[Math.min(best + 1, route.shape.length - 1)]!);
  for (let i = best + 1; i < route.shape.length - 1; i++) remaining += haversineMeters(route.shape[i]!, route.shape[i + 1]!);

  let next = route.maneuvers.findIndex((m) => m.beginShapeIndex > best);
  if (next === -1) next = route.maneuvers.length - 1;
  let toNext = 0;
  const target = route.maneuvers[next]?.beginShapeIndex ?? route.shape.length - 1;
  toNext = haversineMeters(pos, route.shape[Math.min(best + 1, target)]!);
  for (let i = best + 1; i < target; i++) toNext += haversineMeters(route.shape[i]!, route.shape[i + 1]!);

  const threshold = Math.max(40, accuracyM * 1.5);
  return {
    nearestShapeIndex: best,
    offRouteM: bestD,
    isOffRoute: bestD > threshold,
    remainingM: remaining,
    nextManeuverIndex: next,
    distanceToNextManeuverM: toNext,
  };
}

/** Rescale ETA by observed progress (no traffic data): remaining / route-average speed. */
export function estimateRemainingSeconds(route: RouteOption, remainingM: number): number {
  if (route.distanceM <= 0) return 0;
  return Math.round(route.durationS * (remainingM / route.distanceM));
}
