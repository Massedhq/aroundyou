import type { LatLng, RoadReportType } from "@around-you/shared-types";
import { haversineMeters } from "./geo";

/** How long each report type stays visible without confirmation (minutes). */
export const REPORT_TTL_MIN: Record<RoadReportType, number> = {
  police: 45,
  accident: 60,
  construction: 24 * 60,
  congestion: 30,
  road_closed: 6 * 60,
  object_on_road: 45,
  flooding: 6 * 60,
  hazard: 60,
  disabled_vehicle: 45,
  weather_hazard: 3 * 60,
};

/** Radius inside which a new report of the same type is treated as a duplicate (m). */
export const DEDUPE_RADIUS_M: Record<RoadReportType, number> = {
  police: 300,
  accident: 200,
  construction: 400,
  congestion: 500,
  road_closed: 300,
  object_on_road: 150,
  flooding: 400,
  hazard: 200,
  disabled_vehicle: 150,
  weather_hazard: 1000,
};

export interface StoredReport {
  id: string;
  type: RoadReportType;
  location: LatLng;
  createdAt: string;
  expiresAt: string;
  confirmations: number;
  rejections: number;
  reporterTrust: number; // 0..1, from reporter history
  status: "active" | "expired" | "removed";
}

export function computeExpiry(type: RoadReportType, from: Date): Date {
  return new Date(from.getTime() + REPORT_TTL_MIN[type] * 60_000);
}

/** Each "still there" vote extends life by half the base TTL, capped at 3× base from now. */
export function extendOnConfirm(r: StoredReport, now: Date): string {
  const base = REPORT_TTL_MIN[r.type] * 60_000;
  const current = Date.parse(r.expiresAt);
  const extended = Math.max(current, now.getTime()) + base / 2;
  return new Date(Math.min(extended, now.getTime() + base * 3)).toISOString();
}

export function findDuplicate(
  existing: StoredReport[],
  incoming: { type: RoadReportType; location: LatLng },
  now: Date,
): StoredReport | null {
  let best: StoredReport | null = null;
  let bestD = Infinity;
  for (const r of existing) {
    if (r.type !== incoming.type || r.status !== "active") continue;
    if (Date.parse(r.expiresAt) <= now.getTime()) continue;
    const d = haversineMeters(r.location, incoming.location);
    if (d <= DEDUPE_RADIUS_M[r.type] && d < bestD) {
      best = r;
      bestD = d;
    }
  }
  return best;
}

/**
 * Confidence 0..1 shown to users as Low / Medium / High.
 * Bayesian-ish: prior from reporter trust, updated by votes, decayed by age.
 */
export function confidence(r: StoredReport, now: Date): number {
  const alpha = 1 + r.reporterTrust * 2 + r.confirmations;
  const beta = 1 + r.rejections * 1.5;
  const base = alpha / (alpha + beta);
  const ttl = Date.parse(r.expiresAt) - Date.parse(r.createdAt);
  const age = now.getTime() - Date.parse(r.createdAt);
  const decay = ttl > 0 ? Math.max(0.3, 1 - (age / ttl) * 0.5) : 0.3;
  return Math.max(0, Math.min(1, base * decay));
}

export function confidenceLabel(c: number): "low" | "medium" | "high" {
  return c >= 0.7 ? "high" : c >= 0.45 ? "medium" : "low";
}

/** Remove when rejections clearly outweigh confirmations. */
export function shouldAutoRemove(r: StoredReport): boolean {
  return r.rejections >= 3 && r.rejections > r.confirmations * 2;
}

/* ------------------------------------------------------------------ */
/* Abuse prevention                                                    */
/* ------------------------------------------------------------------ */

export interface ReporterHistory {
  reportsLastHour: number;
  reportsLastDay: number;
  removedRatio: number; // share of their reports auto-removed / moderated
  accountAgeDays: number;
}

export type ReportGate =
  | { allowed: true; requiresModeration: boolean }
  | { allowed: false; reason: "rate_limited" | "untrusted" };

export function gateReport(h: ReporterHistory): ReportGate {
  if (h.reportsLastHour >= 10 || h.reportsLastDay >= 40) return { allowed: false, reason: "rate_limited" };
  if (h.removedRatio > 0.6 && h.reportsLastDay > 3) return { allowed: false, reason: "untrusted" };
  return { allowed: true, requiresModeration: h.accountAgeDays < 2 || h.removedRatio > 0.3 };
}

export function reporterTrust(h: Pick<ReporterHistory, "removedRatio" | "accountAgeDays">): number {
  const age = Math.min(1, h.accountAgeDays / 30);
  return Math.max(0, Math.min(1, age * (1 - h.removedRatio)));
}

/* ------------------------------------------------------------------ */
/* Distracted-driving guard                                            */
/* ------------------------------------------------------------------ */

/**
 * While moving above walking speed, the app only allows one-tap reports
 * (no free text). The passenger toggle is user-asserted.
 */
export function allowFreeText(speedMps: number | null, passengerMode: boolean): boolean {
  if (passengerMode) return true;
  return speedMps === null || speedMps < 3;
}

/** Copy used everywhere a police report is shown. */
export const POLICE_DISCLAIMER =
  "Community-reported observation. Not verified and not live law-enforcement tracking.";
