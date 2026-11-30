import { and, desc, eq, gt, inArray, isNotNull, isNull } from "drizzle-orm";
import type { Db } from "@around-you/database";
import { tables as t } from "@around-you/database";
import { planDelivery, type PushMessage, type PushProvider, type Preference, type QuietHours } from "@around-you/notifications";
import type { NotificationType } from "@around-you/shared-types";
import { notificationType } from "@around-you/shared-types";
import { z } from "zod";
import { parse, type AuthContext } from "./core";

export interface NotifyInput {
  userIds: string[];
  type: NotificationType;
  title: string;
  body: string;
  data?: Record<string, string>;
  scopes?: Partial<Record<Preference["scopeKind"], string>>;
  dedupeKey?: string;
}

/** Pluggable so tests and the realtime service can capture pushes. */
export interface RealtimePublisher { publish(userId: string, event: { kind: string; payload: unknown }): Promise<void> }
export const noopPublisher: RealtimePublisher = { async publish() {} };

/** Publishes to services/realtime. Fire-and-forget: realtime is a hint channel, never the source of truth. */
export function httpPublisher(baseUrl: string, secret: string, fetchImpl: typeof fetch = fetch): RealtimePublisher {
  return {
    async publish(userId, event) {
      try {
        await fetchImpl(`${baseUrl.replace(/\/$/, "")}/publish`, { method: "POST", headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" }, body: JSON.stringify([{ userId, event }]), signal: AbortSignal.timeout(2000) });
      } catch { /* realtime down → clients fall back to polling */ }
    },
  };
}

export async function notify(db: Db, input: NotifyInput, push: PushProvider | null, rt: RealtimePublisher = noopPublisher) {
  const unique = [...new Set(input.userIds)];
  if (!unique.length) return { delivered: 0 };
  const [prefs, quiet, recent, devices] = await Promise.all([
    db.select().from(t.notificationPreferences).where(and(inArray(t.notificationPreferences.userId, unique), eq(t.notificationPreferences.type, input.type))),
    db.select().from(t.quietHours).where(inArray(t.quietHours.userId, unique)),
    input.dedupeKey
      ? db.select({ userId: t.notifications.userId, k: t.notifications.dedupeKey }).from(t.notifications)
          .where(and(inArray(t.notifications.userId, unique), eq(t.notifications.dedupeKey, input.dedupeKey), gt(t.notifications.createdAt, new Date(Date.now() - 10 * 60_000))))
      : Promise.resolve([] as Array<{ userId: string; k: string | null }>),
    db.select({ userId: t.devices.userId, token: t.devices.pushToken }).from(t.devices)
      .where(and(inArray(t.devices.userId, unique), isNull(t.devices.revokedAt), isNotNull(t.devices.pushToken))),
  ]);
  const messages: PushMessage[] = [];
  let delivered = 0;
  for (const uid of unique) {
    const q = quiet.find((x) => x.userId === uid);
    const quietCfg: QuietHours | null = q ? { enabled: q.enabled, startMinute: q.startMinute, endMinute: q.endMinute, timezone: q.timezone } : null;
    const plan = planDelivery(
      { type: input.type, scopes: input.scopes ?? {}, dedupeKey: input.dedupeKey },
      prefs.filter((p) => p.userId === uid).map((p) => ({ ...p, scopeKind: p.scopeKind as Preference["scopeKind"], type: p.type as NotificationType })),
      quietCfg,
      new Date(),
      new Set(recent.filter((r) => r.userId === uid).map((r) => r.k!)),
    );
    if (plan.suppressedReason === "duplicate" || plan.suppressedReason === "muted") continue;
    if (plan.inApp || plan.push) {
      await db.insert(t.notifications).values({
        userId: uid, type: input.type, priority: plan.priority, title: input.title, body: input.body, data: input.data ?? null,
        dedupeKey: input.dedupeKey ?? null, pushStatus: plan.push ? "queued" : plan.suppressedReason ?? "in_app_only",
      });
      await rt.publish(uid, { kind: "notification", payload: { type: input.type, title: input.title, body: input.body, priority: plan.priority, vibrate: plan.vibrate } });
      delivered++;
    }
    if (plan.push) for (const d of devices.filter((x) => x.userId === uid)) messages.push({ token: d.token!, title: input.title, body: input.body, data: input.data, channel: plan.channel, priority: plan.priority });
  }
  if (push && messages.length) {
    const results = await push.send(messages);
    const dead = results.filter((r) => r.invalidToken).map((r) => r.token);
    if (dead.length) await db.update(t.devices).set({ pushToken: null }).where(inArray(t.devices.pushToken, dead));
  }
  return { delivered, pushes: messages.length };
}

export async function listNotifications(db: Db, ctx: AuthContext, limit = 50) {
  return db.select().from(t.notifications).where(eq(t.notifications.userId, ctx.userId)).orderBy(desc(t.notifications.createdAt)).limit(Math.min(limit, 200));
}

export async function markRead(db: Db, ctx: AuthContext, ids: unknown) {
  const list = parse(z.array(z.string().uuid()).max(200), ids);
  if (list.length) await db.update(t.notifications).set({ readAt: new Date() }).where(and(eq(t.notifications.userId, ctx.userId), inArray(t.notifications.id, list)));
  return { updated: list.length };
}

export async function setPreference(db: Db, ctx: AuthContext, input: unknown) {
  const d = parse(z.object({
    type: notificationType, scopeKind: z.enum(["global", "person", "circle", "camera", "property"]).default("global"),
    scopeId: z.string().max(64).nullable().default(null), push: z.boolean(), inApp: z.boolean(), vibrate: z.boolean(),
  }), input);
  if (d.type === "sos") return { saved: false, note: "Emergency alerts can't be turned off." };
  await db.delete(t.notificationPreferences).where(and(
    eq(t.notificationPreferences.userId, ctx.userId), eq(t.notificationPreferences.type, d.type), eq(t.notificationPreferences.scopeKind, d.scopeKind),
    d.scopeId ? eq(t.notificationPreferences.scopeId, d.scopeId) : isNull(t.notificationPreferences.scopeId),
  ));
  await db.insert(t.notificationPreferences).values({ userId: ctx.userId, ...d });
  return { saved: true };
}

export async function setQuietHours(db: Db, ctx: AuthContext, input: unknown) {
  const d = parse(z.object({ enabled: z.boolean(), startMinute: z.number().int().min(0).max(1439), endMinute: z.number().int().min(0).max(1439), timezone: z.string().max(64) }), input);
  try { new Intl.DateTimeFormat("en-US", { timeZone: d.timezone }); } catch { throw new Error("Unknown timezone"); }
  await db.insert(t.quietHours).values({ userId: ctx.userId, ...d }).onConflictDoUpdate({ target: t.quietHours.userId, set: d });
  return { saved: true };
}
