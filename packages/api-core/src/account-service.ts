import { and, eq, inArray, isNull, lte, or, sql } from "drizzle-orm";
import type { Db } from "@around-you/database";
import { lat, lng, tables as t } from "@around-you/database";
import { verifyPassword } from "@around-you/authentication";
import { z } from "zod";
import { AppError, audit, notFound, parse, type AuthContext } from "./core";

export const DELETION_GRACE_DAYS = 14;

export async function me(db: Db, ctx: AuthContext) {
  const [u] = await db.select({ id: t.users.id, email: t.users.email, emailVerifiedAt: t.users.emailVerifiedAt, mfaEnabledAt: t.users.mfaEnabledAt, status: t.users.status, createdAt: t.users.createdAt })
    .from(t.users).where(eq(t.users.id, ctx.userId));
  if (!u) throw notFound("Account");
  const [p] = await db.select().from(t.userProfiles).where(eq(t.userProfiles.userId, ctx.userId));
  const [pending] = await db.select().from(t.dataDeletionRequests).where(and(eq(t.dataDeletionRequests.userId, ctx.userId), isNull(t.dataDeletionRequests.completedAt), isNull(t.dataDeletionRequests.cancelledAt)));
  return { ...u, profile: p ?? null, pendingDeletion: pending ? { scheduledFor: pending.scheduledFor } : null };
}

const profilePatch = z.object({
  displayName: z.string().trim().min(1).max(60).optional(),
  avatarUrl: z.string().url().max(500).nullable().optional(),
  countryCode: z.string().length(2).optional(),
  timezone: z.string().max(64).optional(),
  units: z.enum(["imperial", "metric"]).optional(),
  theme: z.enum(["system", "light", "dark"]).optional(),
  textScale: z.number().min(0.85).max(2).optional(),
  dashboardLayout: z.array(z.string().max(40)).max(20).optional(),
  enabledFeatures: z.object({ people: z.boolean(), drive: z.boolean(), cameras: z.boolean(), safety: z.boolean() }).optional(),
});
export async function updateProfile(db: Db, ctx: AuthContext, input: unknown) {
  const d = parse(profilePatch, input);
  await db.update(t.userProfiles).set({ ...d, updatedAt: new Date() }).where(eq(t.userProfiles.userId, ctx.userId));
  return { saved: true };
}

/** Machine-readable export of everything we hold about the user (JSON). */
export async function exportData(db: Db, ctx: AuthContext) {
  const uid = ctx.userId;
  const [account, devices, circles, sharing, current, history, trips, places, contacts, sos, checkIns, cameras, notifications, consents, reports] = await Promise.all([
    me(db, ctx),
    db.select({ id: t.devices.id, name: t.devices.name, platform: t.devices.platform, createdAt: t.devices.createdAt }).from(t.devices).where(eq(t.devices.userId, uid)),
    db.select().from(t.circleMemberships).where(eq(t.circleMemberships.userId, uid)),
    db.select().from(t.sharingPermissions).where(eq(t.sharingPermissions.userId, uid)),
    db.select({ lat: lat(t.locationUpdates.point), lng: lng(t.locationUpdates.point), recordedAt: t.locationUpdates.recordedAt }).from(t.locationUpdates).where(eq(t.locationUpdates.userId, uid)),
    db.select({ lat: lat(t.locationHistory.point), lng: lng(t.locationHistory.point), recordedAt: t.locationHistory.recordedAt, speedMps: t.locationHistory.speedMps }).from(t.locationHistory).where(eq(t.locationHistory.userId, uid)),
    db.select({ id: t.trips.id, startedAt: t.trips.startedAt, endedAt: t.trips.endedAt, distanceM: t.trips.distanceM }).from(t.trips).where(eq(t.trips.userId, uid)),
    db.select({ label: t.savedPlaces.label, kind: t.savedPlaces.kind, lat: lat(t.savedPlaces.point), lng: lng(t.savedPlaces.point) }).from(t.savedPlaces).where(eq(t.savedPlaces.userId, uid)),
    db.select().from(t.emergencyContacts).where(eq(t.emergencyContacts.userId, uid)),
    db.select({ id: t.sosEvents.id, trigger: t.sosEvents.trigger, state: t.sosEvents.state, createdAt: t.sosEvents.createdAt }).from(t.sosEvents).where(eq(t.sosEvents.userId, uid)),
    db.select().from(t.safetyCheckIns).where(eq(t.safetyCheckIns.userId, uid)),
    db.select({ id: t.cameras.id, name: t.cameras.name, room: t.cameras.room }).from(t.cameras).where(eq(t.cameras.ownerId, uid)),
    db.select().from(t.notifications).where(eq(t.notifications.userId, uid)),
    db.select().from(t.consentRecords).where(eq(t.consentRecords.userId, uid)),
    db.select({ id: t.roadReports.id, type: t.roadReports.type, createdAt: t.roadReports.createdAt }).from(t.roadReports).where(eq(t.roadReports.reporterId, uid)),
  ]);
  await audit(db, { actorId: uid, action: "account.data_exported" });
  return { exportedAt: new Date().toISOString(), format: "around-you-export-v1", account, devices, circles, sharing, currentLocation: current, locationHistory: history, trips, places, emergencyContacts: contacts, sosEvents: sos, checkIns, cameras, notifications, consents, roadReports: reports, note: "Camera recordings are stored on your own Home Bridge/storage and are not included." };
}

export async function requestDeletion(db: Db, ctx: AuthContext, input: unknown) {
  const { password } = parse(z.object({ password: z.string().min(1) }), input);
  const [u] = await db.select({ h: t.users.passwordHash }).from(t.users).where(eq(t.users.id, ctx.userId));
  if (!u?.h || !(await verifyPassword(u.h, password))) throw new AppError(401, "invalid_credentials", "Password is incorrect.");
  const scheduledFor = new Date(Date.now() + DELETION_GRACE_DAYS * 86_400_000);
  await db.insert(t.dataDeletionRequests).values({ userId: ctx.userId, scheduledFor });
  await db.update(t.users).set({ status: "pending_deletion" }).where(eq(t.users.id, ctx.userId));
  // Stop sharing immediately, sign out everywhere else.
  await db.update(t.sharingPermissions).set({ precision: "paused" }).where(eq(t.sharingPermissions.userId, ctx.userId));
  await db.delete(t.locationUpdates).where(eq(t.locationUpdates.userId, ctx.userId));
  await db.update(t.authSessions).set({ revokedAt: new Date() }).where(and(eq(t.authSessions.userId, ctx.userId), isNull(t.authSessions.revokedAt)));
  await audit(db, { actorId: ctx.userId, action: "account.deletion_requested" });
  return { scheduledFor: scheduledFor.toISOString(), graceDays: DELETION_GRACE_DAYS };
}

export async function cancelDeletion(db: Db, ctx: AuthContext) {
  await db.update(t.dataDeletionRequests).set({ cancelledAt: new Date() }).where(and(eq(t.dataDeletionRequests.userId, ctx.userId), isNull(t.dataDeletionRequests.completedAt), isNull(t.dataDeletionRequests.cancelledAt)));
  await db.update(t.users).set({ status: "active" }).where(eq(t.users.id, ctx.userId));
  return { cancelled: true };
}

/** Background job. Hard-deletes (cascades) and keeps only a minimal audit trail. */
export async function executeDueDeletions(db: Db, now = new Date()) {
  const due = await db.select().from(t.dataDeletionRequests).where(and(isNull(t.dataDeletionRequests.completedAt), isNull(t.dataDeletionRequests.cancelledAt), lte(t.dataDeletionRequests.scheduledFor, now)));
  for (const r of due) await hardDeleteUser(db, r.userId, r.id);
  return { deleted: due.length };
}

export async function hardDeleteUser(db: Db, userId: string, requestId?: string) {
  // Circles created by the user: transfer to another admin or delete if empty.
  const owned = await db.select({ id: t.circles.id }).from(t.circles).where(eq(t.circles.createdBy, userId));
  for (const c of owned) {
    const [heir] = await db.select().from(t.circleMemberships).where(and(eq(t.circleMemberships.circleId, c.id), eq(t.circleMemberships.status, "active"), sql`${t.circleMemberships.userId} <> ${userId}`)).limit(1);
    if (heir) {
      await db.update(t.circleMemberships).set({ role: "owner" }).where(and(eq(t.circleMemberships.circleId, c.id), eq(t.circleMemberships.userId, heir.userId)));
      await db.update(t.circles).set({ createdBy: heir.userId }).where(eq(t.circles.id, c.id));
    } else {
      await db.delete(t.circles).where(eq(t.circles.id, c.id));
    }
  }
  await db.delete(t.invitations).where(eq(t.invitations.invitedBy, userId));
  await db.delete(t.geofences).where(eq(t.geofences.createdBy, userId));
  await db.delete(t.cameraAccessPermissions).where(or(eq(t.cameraAccessPermissions.grantedBy, userId), eq(t.cameraAccessPermissions.userId, userId)));
  await db.update(t.abuseReports).set({ handledBy: null }).where(eq(t.abuseReports.handledBy, userId));
  await db.delete(t.users).where(eq(t.users.id, userId)); // cascades to everything else
  if (requestId) await db.update(t.dataDeletionRequests).set({ completedAt: new Date() }).where(eq(t.dataDeletionRequests.id, requestId));
  await audit(db, { action: "account.hard_deleted", targetKind: "user", targetId: userId });
}

/** Retention job for location history. */
export async function purgeLocationHistory(db: Db, olderThanDays = 30) {
  const r = await db.delete(t.locationHistory).where(lte(t.locationHistory.recordedAt, new Date(Date.now() - olderThanDays * 86_400_000))).returning({ id: t.locationHistory.id });
  return { purged: r.length };
}

export async function listDevices(db: Db, ctx: AuthContext) {
  return db.select({ id: t.devices.id, name: t.devices.name, platform: t.devices.platform, lastSeenAt: t.devices.lastSeenAt, locationPermission: t.devices.locationPermission, current: sql<boolean>`${t.devices.id} = ${ctx.deviceId ?? null}` })
    .from(t.devices).where(and(eq(t.devices.userId, ctx.userId), isNull(t.devices.revokedAt)));
}
export async function revokeDevice(db: Db, ctx: AuthContext, id: string) {
  const r = await db.update(t.devices).set({ revokedAt: new Date(), pushToken: null }).where(and(eq(t.devices.id, id), eq(t.devices.userId, ctx.userId))).returning({ id: t.devices.id });
  if (!r.length) throw notFound("Device");
  await db.update(t.authSessions).set({ revokedAt: new Date() }).where(and(eq(t.authSessions.deviceId, id), isNull(t.authSessions.revokedAt)));
  await audit(db, { actorId: ctx.userId, action: "device.revoked", targetKind: "device", targetId: id });
  return { revoked: true };
}

export { inArray };
