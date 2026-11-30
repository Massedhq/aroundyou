import { describe, expect, it } from "vitest";
import type { LocationSample } from "@around-you/shared-types";
import {
  OfflineLocationQueue,
  classifyFreshness,
  classifyMotion,
  coarsen,
  evaluateGeofences,
  filterSample,
  haversineMeters,
  memoryQueueStorage,
  planSampling,
  resolveSpeed,
  shouldPersistHistory,
} from "./index";

const s = (over: Partial<LocationSample>): LocationSample => ({
  lat: 33.1507,
  lng: -96.8236,
  accuracy: 10,
  speed: null,
  heading: null,
  altitude: null,
  recordedAt: "2026-11-30T15:00:00.000Z",
  battery: 0.8,
  isCharging: false,
  motion: "unknown",
  ...over,
});

describe("haversine", () => {
  it("matches a known distance (Frisco → downtown Dallas ≈ 41.6 km)", () => {
    const d = haversineMeters({ lat: 33.1507, lng: -96.8236 }, { lat: 32.7767, lng: -96.797 });
    expect(d).toBeGreaterThan(41_000);
    expect(d).toBeLessThan(42_000);
  });
  it("is zero for identical points", () => {
    expect(haversineMeters({ lat: 1, lng: 1 }, { lat: 1, lng: 1 })).toBe(0);
  });
});

describe("speed calculation", () => {
  it("prefers accurate device speed", () => {
    expect(resolveSpeed(null, s({ speed: 20 }))).toEqual({ mps: 20, source: "device" });
  });
  it("ignores iOS -1 speed and computes from samples", () => {
    const a = s({});
    const b = s({ lat: 33.1597, speed: -1, recordedAt: "2026-11-30T15:00:50.000Z" }); // ~1 km in 50 s
    const r = resolveSpeed(a, b);
    expect(r.source).toBe("computed");
    expect(r.mps!).toBeGreaterThan(19);
    expect(r.mps!).toBeLessThan(21);
  });
  it("reports 0 for jitter within accuracy radius", () => {
    const a = s({ accuracy: 20 });
    const b = s({ lat: 33.15075, accuracy: 20, recordedAt: "2026-11-30T15:00:10.000Z" });
    expect(resolveSpeed(a, b)).toEqual({ mps: 0, source: "computed" });
  });
  it("refuses to compute across long gaps", () => {
    const b = s({ lat: 33.2, recordedAt: "2026-11-30T15:10:00.000Z" });
    expect(resolveSpeed(s({}), b).source).toBe("none");
  });
});

describe("filtering", () => {
  it("rejects low accuracy", () => {
    expect(filterSample(null, s({ accuracy: 500 }))).toEqual({ accept: false, reason: "low_accuracy" });
  });
  it("rejects teleports", () => {
    const b = s({ lat: 34.15, recordedAt: "2026-11-30T15:00:10.000Z" });
    expect(filterSample(s({}), b)).toEqual({ accept: false, reason: "teleport" });
  });
  it("rejects out-of-order samples", () => {
    const b = s({ recordedAt: "2026-11-30T14:59:00.000Z" });
    expect(filterSample(s({}), b)).toEqual({ accept: false, reason: "stale_order" });
  });
});

describe("motion & freshness", () => {
  it("classifies speeds", () => {
    expect(classifyMotion(0.1)).toBe("stationary");
    expect(classifyMotion(1.4)).toBe("walking");
    expect(classifyMotion(25)).toBe("driving");
    expect(classifyMotion(25, "cycling")).toBe("cycling");
    expect(classifyMotion(null)).toBe("unknown");
  });
  it("classifies freshness", () => {
    const now = new Date("2026-11-30T15:01:00.000Z");
    expect(classifyFreshness(s({}), now)).toBe("live");
    expect(classifyFreshness(s({ accuracy: 300 }), now)).toBe("inaccurate");
    expect(classifyFreshness(s({}), new Date("2026-11-30T15:10:00.000Z"))).toBe("delayed");
    expect(classifyFreshness(s({}), new Date("2026-11-30T17:00:00.000Z"))).toBe("unavailable");
    expect(classifyFreshness(null)).toBe("unavailable");
  });
});

describe("adaptive sampling", () => {
  it("navigation and SOS get high accuracy", () => {
    expect(planSampling({ motion: "stationary", battery: 0.05, isCharging: false, navigating: true, sosActive: false }).accuracy).toBe("high");
    expect(planSampling({ motion: "stationary", battery: 0.05, isCharging: false, navigating: false, sosActive: true }).intervalMs).toBe(5000);
  });
  it("backs off on low battery", () => {
    const normal = planSampling({ motion: "driving", battery: 0.8, isCharging: false, navigating: false, sosActive: false });
    const low = planSampling({ motion: "driving", battery: 0.1, isCharging: false, navigating: false, sosActive: false });
    expect(low.intervalMs).toBe(normal.intervalMs * 3);
    expect(low.accuracy).toBe("balanced");
  });
  it("does not back off while charging", () => {
    const p = planSampling({ motion: "driving", battery: 0.1, isCharging: true, navigating: false, sosActive: false });
    expect(p.intervalMs).toBe(10_000);
  });
});

describe("approximate sharing", () => {
  it("snaps to a 2-decimal grid", () => {
    expect(coarsen({ lat: 33.15071, lng: -96.82364 })).toEqual({ lat: 33.15, lng: -96.82 });
  });
});

describe("geofences", () => {
  const home = { id: "home", center: { lat: 33.1507, lng: -96.8236 }, radiusMeters: 150 };
  it("does not emit on first observation, then emits leave/arrive", () => {
    let r = evaluateGeofences([home], {}, { lat: 33.1507, lng: -96.8236, accuracy: 10 });
    expect(r.transitions).toEqual([]);
    expect(r.state.home).toBe("inside");
    r = evaluateGeofences([home], r.state, { lat: 33.1547, lng: -96.8236, accuracy: 10 }); // ~445 m
    expect(r.transitions).toEqual([{ geofenceId: "home", kind: "leave" }]);
    r = evaluateGeofences([home], r.state, { lat: 33.1507, lng: -96.8236, accuracy: 10 });
    expect(r.transitions).toEqual([{ geofenceId: "home", kind: "arrive" }]);
  });
  it("hysteresis band suppresses boundary flapping", () => {
    const start = { home: "inside" as const };
    const edge = { lat: 33.1507 + 155 / 111_320, lng: -96.8236, accuracy: 10 }; // 155 m: inside band
    expect(evaluateGeofences([home], start, edge).transitions).toEqual([]);
  });
  it("ignores fixes less accurate than the fence", () => {
    const r = evaluateGeofences([home], { home: "inside" }, { lat: 40, lng: -96, accuracy: 500 });
    expect(r.transitions).toEqual([]);
  });
});

describe("offline queue", () => {
  it("flushes in batches and keeps data on failure", async () => {
    const q = new OfflineLocationQueue(memoryQueueStorage(), 100);
    for (let i = 0; i < 5; i++) await q.enqueue(s({ recordedAt: `2026-11-30T15:00:0${i}.000Z` }));
    let calls = 0;
    await expect(
      q.flush(async () => {
        calls++;
        if (calls === 2) throw new Error("offline");
      }, 2),
    ).rejects.toThrow("offline");
    expect(await q.size()).toBe(3);
    expect(await q.flush(async () => {}, 2)).toBe(3);
    expect(await q.size()).toBe(0);
  });
  it("thins old samples when over capacity", async () => {
    const q = new OfflineLocationQueue(memoryQueueStorage(), 10);
    for (let i = 0; i < 11; i++) await q.enqueue(s({}));
    expect(await q.size()).toBeLessThanOrEqual(10);
  });
});

describe("history write throttling", () => {
  it("persists on distance, time, or heading change only", () => {
    const a = { lat: 33.15, lng: -96.82, recordedAt: "2026-11-30T15:00:00.000Z", heading: 90 };
    expect(shouldPersistHistory(null, a)).toBe(true);
    expect(shouldPersistHistory(a, { ...a, recordedAt: "2026-11-30T15:00:10.000Z" })).toBe(false);
    expect(shouldPersistHistory(a, { ...a, lat: 33.151, recordedAt: "2026-11-30T15:00:10.000Z" })).toBe(true);
    expect(shouldPersistHistory(a, { ...a, heading: 180, recordedAt: "2026-11-30T15:00:10.000Z" })).toBe(true);
    expect(shouldPersistHistory(a, { ...a, recordedAt: "2026-11-30T15:06:00.000Z" })).toBe(true);
  });
});
