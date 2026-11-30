import { describe, expect, it } from "vitest";
import {
  buildValhallaRequest, confidence, confidenceLabel, decodePolyline6, encodePolyline6, extendOnConfirm,
  findDuplicate, gateReport, allowFreeText, parseValhallaResponse, parseWzdx, shouldAutoRemove,
  trackProgress, computeExpiry, requestRoute, RoutingUnavailableError, TrafficRegistry, type StoredReport,
} from "./index";

const now = new Date("2026-11-30T15:00:00Z");
const rep = (o: Partial<StoredReport> = {}): StoredReport => ({
  id: "r1", type: "police", location: { lat: 33.15, lng: -96.82 },
  createdAt: now.toISOString(), expiresAt: computeExpiry("police", now).toISOString(),
  confirmations: 0, rejections: 0, reporterTrust: 0.5, status: "active", ...o,
});

describe("road reports", () => {
  it("expires police reports after 45 minutes", () => {
    expect(computeExpiry("police", now).toISOString()).toBe("2026-11-30T15:45:00.000Z");
  });
  it("detects duplicates within radius and same type only", () => {
    const existing = [rep()];
    expect(findDuplicate(existing, { type: "police", location: { lat: 33.1501, lng: -96.8201 } }, now)?.id).toBe("r1");
    expect(findDuplicate(existing, { type: "accident", location: { lat: 33.1501, lng: -96.8201 } }, now)).toBeNull();
    expect(findDuplicate(existing, { type: "police", location: { lat: 33.2, lng: -96.82 } }, now)).toBeNull();
  });
  it("ignores expired reports for dedupe", () => {
    const later = new Date("2026-11-30T16:00:00Z");
    expect(findDuplicate([rep()], { type: "police", location: { lat: 33.15, lng: -96.82 } }, later)).toBeNull();
  });
  it("confirmations raise confidence, rejections lower it", () => {
    const base = confidence(rep(), now);
    expect(confidence(rep({ confirmations: 4 }), now)).toBeGreaterThan(base);
    expect(confidence(rep({ rejections: 4 }), now)).toBeLessThan(base);
    expect(confidenceLabel(confidence(rep({ confirmations: 6, reporterTrust: 1 }), now))).toBe("high");
  });
  it("caps extension at 3x TTL", () => {
    let r = rep();
    for (let i = 0; i < 20; i++) r = { ...r, expiresAt: extendOnConfirm(r, now) };
    expect(Date.parse(r.expiresAt) - now.getTime()).toBeLessThanOrEqual(45 * 60_000 * 3);
  });
  it("auto-removes heavily rejected reports", () => {
    expect(shouldAutoRemove(rep({ rejections: 3, confirmations: 1 }))).toBe(true);
    expect(shouldAutoRemove(rep({ rejections: 3, confirmations: 2 }))).toBe(false);
  });
  it("rate limits and moderates new accounts", () => {
    expect(gateReport({ reportsLastHour: 10, reportsLastDay: 10, removedRatio: 0, accountAgeDays: 100 })).toEqual({ allowed: false, reason: "rate_limited" });
    expect(gateReport({ reportsLastHour: 0, reportsLastDay: 0, removedRatio: 0, accountAgeDays: 0 })).toEqual({ allowed: true, requiresModeration: true });
  });
  it("blocks free text while driving unless passenger", () => {
    expect(allowFreeText(20, false)).toBe(false);
    expect(allowFreeText(20, true)).toBe(true);
    expect(allowFreeText(0, false)).toBe(true);
  });
});

describe("routing", () => {
  it("round-trips polyline6", () => {
    const pts = [{ lat: 33.150701, lng: -96.823601 }, { lat: 33.16, lng: -96.81 }, { lat: 32.7767, lng: -96.797 }];
    expect(decodePolyline6(encodePolyline6(pts))).toEqual(pts);
  });
  it("builds Valhalla requests honoring avoid options", () => {
    const r = buildValhallaRequest({ origin: { lat: 1, lng: 2 }, destination: { lat: 3, lng: 4 }, waypoints: [], costing: "auto", avoidTolls: true, avoidHighways: false, alternates: 2 });
    expect(r.locations[0]).toEqual({ lat: 1, lon: 2, type: "break" });
    expect(r.costing_options.auto!.use_tolls).toBe(0);
    expect(r.costing_options.auto!.use_highways).toBe(1);
  });
  const shape = [{ lat: 33.15, lng: -96.82 }, { lat: 33.16, lng: -96.82 }, { lat: 33.16, lng: -96.80 }];
  const trip = { summary: { length: 3.0, time: 300 }, legs: [{ shape: encodePolyline6(shape), maneuvers: [
    { instruction: "Head north", type: 1, length: 1.1, time: 100, begin_shape_index: 0 },
    { instruction: "Turn right", type: 10, length: 1.9, time: 200, begin_shape_index: 1 },
    { instruction: "Arrive", type: 4, length: 0, time: 0, begin_shape_index: 2 },
  ] }] };
  it("parses response, labels as non-traffic-aware", () => {
    const routes = parseValhallaResponse({ trip, alternates: [{ trip }] });
    expect(routes).toHaveLength(2);
    expect(routes[0]!.trafficAware).toBe(false);
    expect(routes[0]!.summaryLabel).toContain("typical");
    expect(routes[0]!.distanceM).toBe(3000);
  });
  it("tracks progress and detects off-route", () => {
    const route = parseValhallaResponse({ trip })[0]!;
    const on = trackProgress(route, { lat: 33.155, lng: -96.82 }, 10);
    expect(on.isOffRoute).toBe(false);
    expect(on.nextManeuverIndex).toBe(1);
    expect(on.distanceToNextManeuverM).toBeGreaterThan(500);
    const off = trackProgress(route, { lat: 33.155, lng: -96.81 }, 10);
    expect(off.isOffRoute).toBe(true);
  });
  it("fails clearly when engine is not configured", async () => {
    await expect(requestRoute("", { origin: { lat: 1, lng: 1 }, destination: { lat: 2, lng: 2 }, waypoints: [], costing: "auto", avoidTolls: false, avoidHighways: false, alternates: 0 })).rejects.toBeInstanceOf(RoutingUnavailableError);
  });
});

describe("traffic sources", () => {
  it("parses WZDx features inside bbox", () => {
    const ev = parseWzdx("txdot", { features: [
      { id: "a", geometry: { type: "LineString", coordinates: [[-96.8, 33.1], [-96.79, 33.11]] }, properties: { vehicle_impact: "all-lanes-closed", core_details: { description: "Bridge work" } } },
      { id: "b", geometry: { type: "Point", coordinates: [-100, 40] }, properties: {} },
    ] }, { south: 32, west: -98, north: 34, east: -95 });
    expect(ev).toHaveLength(1);
    expect(ev[0]!.kind).toBe("closure");
  });
  it("reports no live flow when only event feeds are configured", () => {
    const reg = new TrafficRegistry();
    reg.register({ id: "x", displayName: "x", attribution: "", providesFlow: false, licenceNote: "", isConfigured: () => true, fetchEvents: async () => [] });
    expect(reg.hasLiveFlow()).toBe(false);
  });
});
