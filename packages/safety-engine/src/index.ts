/**
 * Safety logic. Around You is NOT an emergency service and never
 * contacts dispatch automatically. SOS notifies the user's chosen
 * emergency contacts and circle members, and surfaces one-tap dialing
 * of the local emergency number on the device.
 */

export const SAFETY_DISCLAIMER =
  "Around You does not replace emergency services. In an emergency, call your local emergency number.";

/** Local emergency numbers for the one-tap dial button (device handles the call). */
export const EMERGENCY_NUMBERS: Record<string, string> = { US: "911", CA: "911", MX: "911", GB: "999", EU: "112", AU: "000", NZ: "111", IN: "112" };
export const emergencyNumberFor = (country: string | null | undefined) => EMERGENCY_NUMBERS[(country ?? "US").toUpperCase()] ?? "112";

/* ------------------------------------------------------------------ */
/* Potential crash detection — EXPERIMENTAL                            */
/* ------------------------------------------------------------------ */

export const CRASH_DETECTION_LABEL = "Experimental — not validated on real devices. May miss crashes or trigger falsely.";

export interface MotionWindow {
  /** Peak acceleration magnitude (g) observed in the window, gravity removed */
  peakG: number;
  /** Speed (m/s) at start and end of a ~5 s window around the peak */
  speedBeforeMps: number | null;
  speedAfterMps: number | null;
  /** Seconds the device stayed still after the event */
  stillSeconds: number;
  /** User was handling the phone (screen on + touch) — common false-positive source */
  phoneHandled: boolean;
}

export interface CrashConfig {
  minPeakG: number;
  minSpeedBeforeMps: number;
  maxSpeedAfterMps: number;
  minStillSeconds: number;
}
export const DEFAULT_CRASH: CrashConfig = { minPeakG: 4, minSpeedBeforeMps: 7, maxSpeedAfterMps: 1.5, minStillSeconds: 10 };

/** All conditions must hold: high impact + sudden stop from driving speed + stillness, and phone not being handled (drops). */
export function isPotentialCrash(w: MotionWindow, c: CrashConfig = DEFAULT_CRASH): boolean {
  if (w.phoneHandled) return false;
  if (w.peakG < c.minPeakG) return false;
  if (w.speedBeforeMps === null || w.speedBeforeMps < c.minSpeedBeforeMps) return false;
  if (w.speedAfterMps === null || w.speedAfterMps > c.maxSpeedAfterMps) return false;
  return w.stillSeconds >= c.minStillSeconds;
}

/* ------------------------------------------------------------------ */
/* SOS countdown state machine                                         */
/* ------------------------------------------------------------------ */

export type SosState =
  | { phase: "idle" }
  | { phase: "countdown"; trigger: SosTrigger; startedAt: number; seconds: number }
  | { phase: "active"; trigger: SosTrigger; activatedAt: number }
  | { phase: "cancelled"; at: number; trigger: SosTrigger }
  | { phase: "resolved"; at: number };

export type SosTrigger = "manual_button" | "crash_detection" | "missed_check_in" | "trip_overdue";

export type SosAction =
  | { type: "trigger"; trigger: SosTrigger; now: number }
  | { type: "tick"; now: number }
  | { type: "cancel"; now: number }
  | { type: "confirm_now"; now: number }
  | { type: "resolve"; now: number };

/** Countdown length per trigger. Manual press-and-hold still gets a short window to cancel accidental presses. */
export const COUNTDOWN_SEC: Record<SosTrigger, number> = { manual_button: 5, crash_detection: 30, missed_check_in: 60, trip_overdue: 120 };

export function sosReducer(s: SosState, a: SosAction): SosState {
  switch (a.type) {
    case "trigger":
      if (s.phase === "countdown" || s.phase === "active") return s;
      return { phase: "countdown", trigger: a.trigger, startedAt: a.now, seconds: COUNTDOWN_SEC[a.trigger] };
    case "tick":
      if (s.phase === "countdown" && a.now - s.startedAt >= s.seconds * 1000) return { phase: "active", trigger: s.trigger, activatedAt: a.now };
      return s;
    case "cancel":
      if (s.phase === "countdown") return { phase: "cancelled", at: a.now, trigger: s.trigger };
      return s;
    case "confirm_now":
      if (s.phase === "countdown") return { phase: "active", trigger: s.trigger, activatedAt: a.now };
      return s;
    case "resolve":
      if (s.phase === "active") return { phase: "resolved", at: a.now };
      return s;
  }
}

export function secondsRemaining(s: SosState, now: number): number | null {
  if (s.phase !== "countdown") return null;
  return Math.max(0, Math.ceil((s.startedAt + s.seconds * 1000 - now) / 1000));
}

/* ------------------------------------------------------------------ */
/* Check-ins & trip monitoring                                         */
/* ------------------------------------------------------------------ */

export interface CheckIn {
  id: string;
  dueAt: string;
  graceMinutes: number;
  completedAt: string | null;
}

export type CheckInStatus = "pending" | "due" | "missed" | "completed";

export function checkInStatus(c: CheckIn, now = new Date()): CheckInStatus {
  if (c.completedAt) return "completed";
  const due = Date.parse(c.dueAt);
  if (now.getTime() < due) return "pending";
  if (now.getTime() < due + c.graceMinutes * 60_000) return "due";
  return "missed";
}

export interface MonitoredTrip {
  expectedArrival: string;
  bufferMinutes: number;
  arrivedAt: string | null;
  lastLocationAt: string | null;
}

export type TripStatus = "on_track" | "running_late" | "overdue" | "arrived" | "signal_lost";

export function tripStatus(t: MonitoredTrip, now = new Date()): TripStatus {
  if (t.arrivedAt) return "arrived";
  const eta = Date.parse(t.expectedArrival);
  if (t.lastLocationAt && now.getTime() - Date.parse(t.lastLocationAt) > 15 * 60_000) return "signal_lost";
  if (now.getTime() > eta + t.bufferMinutes * 60_000) return "overdue";
  if (now.getTime() > eta) return "running_late";
  return "on_track";
}

/* ------------------------------------------------------------------ */
/* Alerts                                                              */
/* ------------------------------------------------------------------ */

export function speedAlert(speedMps: number, thresholdMph: number, sustainedSeconds: number, minSustainSec = 15): boolean {
  return speedMps * 2.236936 > thresholdMph && sustainedSeconds >= minSustainSec;
}

/** Low battery fires once per discharge cycle. */
export function lowBatteryAlert(prev: number | null, next: number, threshold = 0.15): boolean {
  return next <= threshold && (prev === null || prev > threshold);
}
