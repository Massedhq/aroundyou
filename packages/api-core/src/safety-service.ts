import { and, asc, desc, eq, inArray, isNull, lt, ne } from "drizzle-orm";
import type { Db } from "@around-you/database";
import { lat, lng, tables as t } from "@around-you/database";
import { emergencyContactInput, sosInput } from "@around-you/shared-types";
import { SAFETY_DISCLAIMER, emergencyNumberFor } from "@around-you/safety-engine";
import type { PushProvider } from "@around-you/notifications";
import { z } from "zod";
import { AppError, audit, notFound, parse, type AuthContext, type Mailer } from "./core";
import { notify, type RealtimePublisher } from "./notify-service";

export async function listContacts(db: Db, ctx: AuthContext) {
  return db.select().from(t.emergencyContacts).where(eq(t.emergencyContacts.userId, ctx.userId)).orderBy(asc(t.emergencyContacts.sortOrder));
}
export async function addContact(db: Db, ctx: AuthContext, input: unknown) {
  const d = parse(emergencyContactInput, input);
  const existing = await listContacts(db, ctx);
  if (existing.length >= 10) throw new AppError(400, "limit", "You can add up to 10 emergency contacts.");
  const [c] = await db.insert(t.emergencyContacts).values({ userId: ctx.userId, ...d, sortOrder: existing.length }).returning();
  return c!;
}
export async function deleteContact(db: Db, ctx: AuthContext, id: string) {
  const r = await db.delete(t.emergencyContacts).where(and(eq(t.emergencyContacts.id, id), eq(t.emergencyContacts.userId, ctx.userId))).returning({ id: t.emergencyContacts.id });
  if (!r.length) throw notFound("Contact");
  return { deleted: true };
}

/**
 * Activates an SOS (client already ran the cancellation countdown).
 * Notifies linked emergency contacts + active circle members. Email goes
 * to contacts without accounts. Never calls emergency dispatch.
 */
export async function activateSos(db: Db, ctx: AuthContext, input: unknown, deps: { push: PushProvider | null; mailer: Mailer; rt?: RealtimePublisher; appUrl: string }) {
  const d = parse(sosInput, input);
  const [ev] = await db.insert(t.sosEvents).values({ userId: ctx.userId, trigger: d.trigger, state: "active", point: d.location ?? undefined, accuracyM: d.accuracy, message: d.message ?? null, activatedAt: new Date() }).returning({ id: t.sosEvents.id });
  const [me] = await db.select({ name: t.userProfiles.displayName, country: t.userProfiles.countryCode }).from(t.userProfiles).where(eq(t.userProfiles.userId, ctx.userId));
  const contacts = await listContacts(db, ctx);
  const circles = await db.select({ c: t.circleMemberships.circleId }).from(t.circleMemberships).where(and(eq(t.circleMemberships.userId, ctx.userId), eq(t.circleMemberships.status, "active")));
  const members = circles.length
    ? await db.select({ u: t.circleMemberships.userId }).from(t.circleMemberships).where(and(inArray(t.circleMemberships.circleId, circles.map((c) => c.c)), eq(t.circleMemberships.status, "active"), ne(t.circleMemberships.userId, ctx.userId)))
    : [];
  const recipients = [...new Set([...contacts.map((c) => c.linkedUserId).filter((x): x is string => !!x), ...members.map((m) => m.u)])];
  const name = me?.name ?? "Someone";
  const where = d.location ? `Last location: https://www.openstreetmap.org/?mlat=${d.location.lat}&mlon=${d.location.lng}#map=17/${d.location.lat}/${d.location.lng}` : "Location unavailable.";
  await notify(db, { userIds: recipients, type: "sos", title: `SOS from ${name}`, body: `${name} needs help. ${d.location ? "Tap to see their location." : "Their location is unavailable."}`, data: { sosId: ev!.id, userId: ctx.userId } }, deps.push, deps.rt);
  let emailed = 0;
  for (const c of contacts.filter((x) => !x.linkedUserId && x.email)) {
    try {
      await deps.mailer.send(c.email!, `SOS alert from ${name}`, `${name} triggered an SOS in Around You.\n${d.message ? `Message: ${d.message}\n` : ""}${where}\n\nIf you believe they are in danger, call your local emergency number.\n\n${SAFETY_DISCLAIMER}`);
      emailed++;
    } catch { /* keep going — one failed email must not block others */ }
  }
  await audit(db, { actorId: ctx.userId, action: "safety.sos_activated", targetKind: "sos", targetId: ev!.id, metadata: { trigger: d.trigger, notified: recipients.length, emailed } });
  return {
    sosId: ev!.id, notifiedMembers: recipients.length, emailedContacts: emailed,
    contactsWithoutReach: contacts.filter((c) => !c.linkedUserId && !c.email).map((c) => ({ name: c.name, phone: c.phone })),
    emergencyNumber: emergencyNumberFor(me?.country), disclaimer: SAFETY_DISCLAIMER,
  };
}

/** Record a cancelled countdown (useful for tuning false positives). */
export async function logCancelledSos(db: Db, ctx: AuthContext, trigger: unknown) {
  const tr = z.enum(["manual_button", "crash_detection", "missed_check_in", "trip_overdue"]).parse(trigger);
  await db.insert(t.sosEvents).values({ userId: ctx.userId, trigger: tr, state: "cancelled" });
  return { logged: true };
}

export async function resolveSos(db: Db, ctx: AuthContext, sosId: string, deps: { push: PushProvider | null; rt?: RealtimePublisher }) {
  const r = await db.update(t.sosEvents).set({ state: "resolved", resolvedAt: new Date() }).where(and(eq(t.sosEvents.id, sosId), eq(t.sosEvents.userId, ctx.userId), eq(t.sosEvents.state, "active"))).returning({ id: t.sosEvents.id });
  if (!r.length) throw notFound("Active SOS");
  const circles = await db.select({ c: t.circleMemberships.circleId }).from(t.circleMemberships).where(and(eq(t.circleMemberships.userId, ctx.userId), eq(t.circleMemberships.status, "active")));
  const members = circles.length ? await db.select({ u: t.circleMemberships.userId }).from(t.circleMemberships).where(and(inArray(t.circleMemberships.circleId, circles.map((c) => c.c)), ne(t.circleMemberships.userId, ctx.userId), eq(t.circleMemberships.status, "active"))) : [];
  const [me] = await db.select({ name: t.userProfiles.displayName }).from(t.userProfiles).where(eq(t.userProfiles.userId, ctx.userId));
  await notify(db, { userIds: members.map((m) => m.u), type: "security_alert", title: `${me?.name ?? "Member"} is safe`, body: "The SOS alert was marked resolved." }, deps.push, deps.rt);
  return { resolved: true };
}

export async function sosHistory(db: Db, ctx: AuthContext) {
  return db.select({ id: t.sosEvents.id, trigger: t.sosEvents.trigger, state: t.sosEvents.state, lat: lat(t.sosEvents.point), lng: lng(t.sosEvents.point), createdAt: t.sosEvents.createdAt, resolvedAt: t.sosEvents.resolvedAt })
    .from(t.sosEvents).where(eq(t.sosEvents.userId, ctx.userId)).orderBy(desc(t.sosEvents.createdAt)).limit(100);
}

/* ---------------- Check-ins ---------------- */

export async function scheduleCheckIn(db: Db, ctx: AuthContext, input: unknown) {
  const d = parse(z.object({ label: z.string().max(60).optional(), dueAt: z.string().datetime({ offset: true }), graceMinutes: z.number().int().min(1).max(120).default(10) }), input);
  if (Date.parse(d.dueAt) < Date.now()) throw new AppError(400, "past", "Pick a time in the future.");
  const [c] = await db.insert(t.safetyCheckIns).values({ userId: ctx.userId, label: d.label ?? null, dueAt: new Date(d.dueAt), graceMinutes: d.graceMinutes }).returning();
  return c!;
}
export async function completeCheckIn(db: Db, ctx: AuthContext, id: string) {
  const r = await db.update(t.safetyCheckIns).set({ completedAt: new Date() }).where(and(eq(t.safetyCheckIns.id, id), eq(t.safetyCheckIns.userId, ctx.userId), isNull(t.safetyCheckIns.completedAt))).returning({ id: t.safetyCheckIns.id });
  if (!r.length) throw notFound("Check-in");
  return { completed: true };
}
export const listCheckIns = (db: Db, ctx: AuthContext) =>
  db.select().from(t.safetyCheckIns).where(eq(t.safetyCheckIns.userId, ctx.userId)).orderBy(desc(t.safetyCheckIns.dueAt)).limit(50);

/** Background job: escalate missed check-ins to circle members (not dispatch). */
export async function escalateMissedCheckIns(db: Db, push: PushProvider | null, now = new Date()) {
  const due = await db.select().from(t.safetyCheckIns).where(and(isNull(t.safetyCheckIns.completedAt), isNull(t.safetyCheckIns.escalatedAt), lt(t.safetyCheckIns.dueAt, now)));
  let escalated = 0;
  for (const c of due) {
    if (c.dueAt.getTime() + c.graceMinutes * 60_000 > now.getTime()) continue;
    const circles = await db.select({ c: t.circleMemberships.circleId }).from(t.circleMemberships).where(and(eq(t.circleMemberships.userId, c.userId), eq(t.circleMemberships.status, "active")));
    const members = circles.length ? await db.select({ u: t.circleMemberships.userId }).from(t.circleMemberships).where(and(inArray(t.circleMemberships.circleId, circles.map((x) => x.c)), ne(t.circleMemberships.userId, c.userId), eq(t.circleMemberships.status, "active"))) : [];
    const contacts = await db.select({ u: t.emergencyContacts.linkedUserId }).from(t.emergencyContacts).where(eq(t.emergencyContacts.userId, c.userId));
    const [p] = await db.select({ n: t.userProfiles.displayName }).from(t.userProfiles).where(eq(t.userProfiles.userId, c.userId));
    await notify(db, { userIds: [...members.map((m) => m.u), ...contacts.map((x) => x.u).filter((x): x is string => !!x)], type: "check_in_missed", title: `${p?.n ?? "A member"} missed a check-in`, body: `${c.label ?? "Scheduled check-in"} was due ${c.graceMinutes} min ago. Try reaching them.` }, push);
    await db.update(t.safetyCheckIns).set({ escalatedAt: now }).where(eq(t.safetyCheckIns.id, c.id));
    escalated++;
  }
  return { escalated };
}
