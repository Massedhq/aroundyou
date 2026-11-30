import { describe, expect, it } from "vitest";
import { ExpoPushProvider, inQuietHours, planDelivery, type Preference } from "./index";

const quiet = { enabled: true, startMinute: 22 * 60, endMinute: 7 * 60, timezone: "America/Chicago" };
const night = new Date("2026-12-01T05:00:00Z"); // 23:00 Chicago
const day = new Date("2026-11-30T18:00:00Z"); // 12:00 Chicago

describe("notification delivery", () => {
  it("SOS always delivers, even when muted and in quiet hours", () => {
    const prefs: Preference[] = [{ type: "sos", scopeKind: "global", scopeId: null, push: false, inApp: false, vibrate: false }];
    expect(planDelivery({ type: "sos", scopes: {} }, prefs, quiet, night)).toMatchObject({ push: true, vibrate: true, channel: "emergency" });
  });
  it("quiet hours suppress normal push but keep in-app", () => {
    expect(inQuietHours(quiet, night)).toBe(true);
    expect(inQuietHours(quiet, day)).toBe(false);
    const p = planDelivery({ type: "arrival", scopes: {} }, [], quiet, night);
    expect(p).toMatchObject({ push: false, inApp: true, suppressedReason: "quiet_hours" });
  });
  it("more specific scope wins (camera mute beats global on)", () => {
    const prefs: Preference[] = [
      { type: "camera_motion", scopeKind: "global", scopeId: null, push: true, inApp: true, vibrate: false },
      { type: "camera_motion", scopeKind: "camera", scopeId: "cam1", push: false, inApp: false, vibrate: false },
    ];
    expect(planDelivery({ type: "camera_motion", scopes: { camera: "cam1" } }, prefs, null, day).suppressedReason).toBe("muted");
    expect(planDelivery({ type: "camera_motion", scopes: { camera: "cam2" } }, prefs, null, day).push).toBe(true);
  });
  it("dedupes repeated events", () => {
    expect(planDelivery({ type: "camera_motion", scopes: {}, dedupeKey: "k" }, [], null, day, new Set(["k"])).suppressedReason).toBe("duplicate");
  });
});

describe("Expo push provider", () => {
  it("flags unregistered device tokens", async () => {
    const fake = (async () => new Response(JSON.stringify({ data: [{ status: "ok" }, { status: "error", message: "gone", details: { error: "DeviceNotRegistered" } }] }))) as unknown as typeof fetch;
    const res = await new ExpoPushProvider(undefined, fake).send([
      { token: "a", title: "t", body: "b", channel: "activity", priority: "normal" },
      { token: "b", title: "t", body: "b", channel: "activity", priority: "normal" },
    ]);
    expect(res[0]!.ok).toBe(true);
    expect(res[1]!.invalidToken).toBe(true);
  });
});
