import type { NotificationPriority, NotificationType } from "@around-you/shared-types";

/**
 * Decides, per recipient, whether and how a notification is delivered.
 * Emergency (SOS) always bypasses quiet hours and mutes.
 */
export const DEFAULT_PRIORITY: Record<NotificationType, NotificationPriority> = {
  sos: "critical",
  check_in_missed: "critical",
  security_alert: "high",
  doorbell: "high",
  arrival: "normal",
  departure: "normal",
  speed_alert: "normal",
  low_battery: "normal",
  camera_motion: "normal",
  package: "normal",
  camera_offline: "normal",
  storage_warning: "low",
  traffic_report: "low",
  road_hazard: "normal",
  circle_invite: "normal",
  device_request: "high",
};

export interface Preference {
  type: NotificationType;
  /** scope: null = global; otherwise specific person/circle/camera/property id */
  scopeKind: "global" | "person" | "circle" | "camera" | "property";
  scopeId: string | null;
  push: boolean;
  inApp: boolean;
  vibrate: boolean;
}

export interface QuietHours {
  enabled: boolean;
  startMinute: number; // minutes from local midnight
  endMinute: number;
  timezone: string;
}

export interface NotificationEvent {
  type: NotificationType;
  scopes: Partial<Record<Preference["scopeKind"], string>>;
  dedupeKey?: string;
}

export interface DeliveryPlan {
  push: boolean;
  inApp: boolean;
  vibrate: boolean;
  priority: NotificationPriority;
  /** iOS critical/time-sensitive & Android high-priority channel */
  channel: "emergency" | "alerts" | "activity" | "updates";
  suppressedReason?: "muted" | "quiet_hours" | "duplicate";
}

const SPECIFICITY: Preference["scopeKind"][] = ["camera", "person", "property", "circle", "global"];

function resolvePref(prefs: Preference[], ev: NotificationEvent): Preference | undefined {
  for (const kind of SPECIFICITY) {
    const id = kind === "global" ? null : ev.scopes[kind];
    if (kind !== "global" && !id) continue;
    const p = prefs.find((x) => x.type === ev.type && x.scopeKind === kind && x.scopeId === id);
    if (p) return p;
  }
  return undefined;
}

export function minutesInZone(now: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return h * 60 + m;
}

export function inQuietHours(q: QuietHours | null, now: Date): boolean {
  if (!q?.enabled) return false;
  const m = minutesInZone(now, q.timezone);
  return q.startMinute <= q.endMinute ? m >= q.startMinute && m < q.endMinute : m >= q.startMinute || m < q.endMinute;
}

export function planDelivery(
  ev: NotificationEvent,
  prefs: Preference[],
  quiet: QuietHours | null,
  now = new Date(),
  recentDedupeKeys: ReadonlySet<string> = new Set(),
): DeliveryPlan {
  const priority = DEFAULT_PRIORITY[ev.type];
  const channel = priority === "critical" ? "emergency" : priority === "high" ? "alerts" : priority === "normal" ? "activity" : "updates";
  if (priority === "critical") return { push: true, inApp: true, vibrate: true, priority, channel };
  if (ev.dedupeKey && recentDedupeKeys.has(ev.dedupeKey)) return { push: false, inApp: false, vibrate: false, priority, channel, suppressedReason: "duplicate" };
  const p = resolvePref(prefs, ev) ?? { push: true, inApp: true, vibrate: priority === "high" };
  if (!p.push && !p.inApp) return { push: false, inApp: false, vibrate: false, priority, channel, suppressedReason: "muted" };
  if (p.push && inQuietHours(quiet, now) && priority !== "high") {
    return { push: false, inApp: p.inApp, vibrate: false, priority, channel, suppressedReason: "quiet_hours" };
  }
  return { push: p.push, inApp: p.inApp, vibrate: p.vibrate, priority, channel };
}

/** Push provider abstraction: Expo Push (wraps FCM/APNs) by default; direct FCM/APNs adapters can be added. */
export interface PushMessage {
  token: string;
  title: string;
  body: string;
  data?: Record<string, string>;
  channel: DeliveryPlan["channel"];
  priority: NotificationPriority;
}
export interface PushProvider {
  send(msgs: PushMessage[]): Promise<Array<{ token: string; ok: boolean; error?: string; invalidToken?: boolean }>>;
}

export class ExpoPushProvider implements PushProvider {
  constructor(private accessToken?: string, private fetchImpl: typeof fetch = fetch) {}
  async send(msgs: PushMessage[]) {
    const out: Array<{ token: string; ok: boolean; error?: string; invalidToken?: boolean }> = [];
    for (let i = 0; i < msgs.length; i += 100) {
      const chunk = msgs.slice(i, i + 100);
      const res = await this.fetchImpl("https://exp.host/--/api/v2/push/send", {
        method: "POST",
        headers: { "content-type": "application/json", ...(this.accessToken ? { authorization: `Bearer ${this.accessToken}` } : {}) },
        body: JSON.stringify(
          chunk.map((m) => ({
            to: m.token, title: m.title, body: m.body, data: m.data, channelId: m.channel,
            priority: m.priority === "critical" || m.priority === "high" ? "high" : "default",
            sound: m.priority === "critical" ? "default" : undefined,
            interruptionLevel: m.priority === "critical" ? "time-sensitive" : undefined,
          })),
        ),
      });
      if (!res.ok) {
        chunk.forEach((m) => out.push({ token: m.token, ok: false, error: `HTTP ${res.status}` }));
        continue;
      }
      const json = (await res.json()) as { data: Array<{ status: string; message?: string; details?: { error?: string } }> };
      json.data.forEach((r, idx) =>
        out.push({ token: chunk[idx]!.token, ok: r.status === "ok", error: r.message, invalidToken: r.details?.error === "DeviceNotRegistered" }),
      );
    }
    return out;
  }
}
