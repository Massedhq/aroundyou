import { describe, expect, it } from "vitest";
import { checkInStatus, isPotentialCrash, lowBatteryAlert, secondsRemaining, sosReducer, speedAlert, tripStatus, emergencyNumberFor, type SosState } from "./index";

describe("potential crash detection (experimental)", () => {
  const crash = { peakG: 6, speedBeforeMps: 20, speedAfterMps: 0, stillSeconds: 15, phoneHandled: false };
  it("flags impact + sudden stop + stillness", () => expect(isPotentialCrash(crash)).toBe(true));
  it("ignores dropped phone (handled / not driving)", () => {
    expect(isPotentialCrash({ ...crash, phoneHandled: true })).toBe(false);
    expect(isPotentialCrash({ ...crash, speedBeforeMps: 1 })).toBe(false);
  });
  it("ignores hard braking that keeps moving", () => expect(isPotentialCrash({ ...crash, speedAfterMps: 8 })).toBe(false));
  it("ignores pothole bumps", () => expect(isPotentialCrash({ ...crash, peakG: 2 })).toBe(false));
  it("needs stillness afterwards", () => expect(isPotentialCrash({ ...crash, stillSeconds: 3 })).toBe(false));
});

describe("SOS countdown", () => {
  it("activates after countdown unless cancelled", () => {
    let s: SosState = { phase: "idle" };
    s = sosReducer(s, { type: "trigger", trigger: "crash_detection", now: 0 });
    expect(secondsRemaining(s, 10_000)).toBe(20);
    s = sosReducer(s, { type: "tick", now: 29_000 });
    expect(s.phase).toBe("countdown");
    s = sosReducer(s, { type: "tick", now: 30_000 });
    expect(s.phase).toBe("active");
  });
  it("cancel prevents activation", () => {
    let s: SosState = sosReducer({ phase: "idle" }, { type: "trigger", trigger: "manual_button", now: 0 });
    s = sosReducer(s, { type: "cancel", now: 1000 });
    expect(s.phase).toBe("cancelled");
    expect(sosReducer(s, { type: "tick", now: 60_000 }).phase).toBe("cancelled");
  });
  it("confirm_now skips the wait; duplicate triggers ignored", () => {
    let s: SosState = sosReducer({ phase: "idle" }, { type: "trigger", trigger: "manual_button", now: 0 });
    expect(sosReducer(s, { type: "trigger", trigger: "crash_detection", now: 1 })).toBe(s);
    s = sosReducer(s, { type: "confirm_now", now: 100 });
    expect(s.phase).toBe("active");
    expect(sosReducer(s, { type: "resolve", now: 200 }).phase).toBe("resolved");
  });
});

describe("check-ins and trips", () => {
  const now = new Date("2026-11-30T15:00:00Z");
  it("check-in statuses", () => {
    expect(checkInStatus({ id: "1", dueAt: "2026-11-30T16:00:00Z", graceMinutes: 10, completedAt: null }, now)).toBe("pending");
    expect(checkInStatus({ id: "1", dueAt: "2026-11-30T14:55:00Z", graceMinutes: 10, completedAt: null }, now)).toBe("due");
    expect(checkInStatus({ id: "1", dueAt: "2026-11-30T14:00:00Z", graceMinutes: 10, completedAt: null }, now)).toBe("missed");
    expect(checkInStatus({ id: "1", dueAt: "2026-11-30T14:00:00Z", graceMinutes: 10, completedAt: "2026-11-30T14:01:00Z" }, now)).toBe("completed");
  });
  it("trip statuses", () => {
    const t = { expectedArrival: "2026-11-30T14:50:00Z", bufferMinutes: 15, arrivedAt: null, lastLocationAt: "2026-11-30T14:59:00Z" };
    expect(tripStatus(t, now)).toBe("running_late");
    expect(tripStatus({ ...t, expectedArrival: "2026-11-30T14:00:00Z" }, now)).toBe("overdue");
    expect(tripStatus({ ...t, lastLocationAt: "2026-11-30T14:00:00Z" }, now)).toBe("signal_lost");
    expect(tripStatus({ ...t, arrivedAt: "x" }, now)).toBe("arrived");
  });
});

describe("alerts", () => {
  it("speed alert needs sustained excess", () => {
    expect(speedAlert(35, 70, 20)).toBe(true); // 78 mph
    expect(speedAlert(35, 70, 5)).toBe(false);
    expect(speedAlert(30, 70, 60)).toBe(false); // 67 mph
  });
  it("low battery fires once on crossing", () => {
    expect(lowBatteryAlert(0.2, 0.15)).toBe(true);
    expect(lowBatteryAlert(0.14, 0.13)).toBe(false);
  });
  it("emergency numbers", () => {
    expect(emergencyNumberFor("us")).toBe("911");
    expect(emergencyNumberFor("ZZ")).toBe("112");
  });
});
