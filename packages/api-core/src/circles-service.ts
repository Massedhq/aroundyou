import { and, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import type { Db } from "@around-you/database";
import { lat, lng, tables as t } from "@around-you/database";
import { canCircle, canEditSharing, canViewLocation, inviteCode, sha256 } from "@around-you/authentication";
import { classifyFreshness, coarsen } from "@around-you/location-engine";
import { circleRole, createCircleInput, sharingSettingsInput } from "@around-you/shared-types";
import { z } from "zod";
import { AppError, audit, forbidden, notFound, parse, type AuthContext } from "./core";
import { notify, type RealtimePublisher } from "./notify-service";

async function myRole(db: Db, circleId: string, userId: string) {
  const [m] = await db.select().from(t.circleMemberships)
    .where(and(eq(t.circleMemberships.circleId, circleId), eq(t.circleMemberships.userId, userId), eq(t.circleMemberships.status, "active"))).limit(1);
  return m?.role;
}

export async function createCircle(db: Db, ctx: AuthContext, input: unknown) {
  const d = parse(createCircleInput, input);
  const [c] = await db.insert(t.circles).values({ name: d.name, kind: d.kind, createdBy: ctx.userId }).returning();
  await db.insert(t.circleMemberships).values({ circleId: c!.id, userId: ctx.userId, role: "owner" });
  // Sharing starts PAUSED — the user turns it on explicitly.
  await db.insert(t.sharingPermissions).values({ circleId: c!.id, userId: ctx.userId, precision: "paused" });
  return c!;
}

export async function listCircles(db: Db, ctx: AuthContext) {
  return db.select({ id: t.circles.id, name: t.circles.name, kind: t.circles.kind, role: t.circleMemberships.role,
    memberCount: sql<number>`(select count(*)::int from circle_memberships m2 where m2.circle_id = ${t.circles.id} and m2.status = 'active')` })
    .from(t.circleMemberships).innerJoin(t.circles, eq(t.circles.id, t.circleMemberships.circleId))
    .where(and(eq(t.circleMemberships.userId, ctx.userId), eq(t.circleMemberships.status, "active"), isNull(t.circles.deletedAt)));
}

export async function createInvite(db: Db, ctx: AuthContext, circleId: string, input: unknown) {
  const d = parse(z.object({ role: circleRole.exclude(["owner"]).default("member"), email: z.string().email().optional(), expiresInHours: z.number().int().min(1).max(24 * 14).default(72) }), input ?? {});
  const role = await myRole(db, circleId, ctx.userId);
  if (!canCircle(role, "invite")) throw forbidden("Only circle owners, admins and guardians can invite.");
  if (d.role === "admin" && role !== "owner") throw forbidden("Only the owner can invite admins.");
  const code = inviteCode();
  await db.insert(t.invitations).values({ circleId, invitedBy: ctx.userId, codeHash: sha256(code), role: d.role, email: d.email ?? null, expiresAt: new Date(Date.now() + d.expiresInHours * 3600_000) });
  return { code, expiresInHours: d.expiresInHours };
}

export async function acceptInvite(db: Db, ctx: AuthContext, code: unknown, rt?: RealtimePublisher) {
  const c = parse(z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6,12}$/), code);
  const [inv] = await db.select().from(t.invitations)
    .where(and(eq(t.invitations.codeHash, sha256(c)), isNull(t.invitations.revokedAt), gt(t.invitations.expiresAt, new Date()))).limit(1);
  if (!inv || inv.uses >= inv.maxUses) throw new AppError(400, "invalid_invite", "This invite code is invalid or has expired.");
  if (inv.email) {
    const [u] = await db.select({ email: t.users.email }).from(t.users).where(eq(t.users.id, ctx.userId));
    if (u?.email.toLowerCase() !== inv.email.toLowerCase()) throw new AppError(400, "invalid_invite", "This invite was sent to a different email.");
  }
  const blocked = await db.select().from(t.userBlocks).where(or(
    and(eq(t.userBlocks.blockerId, ctx.userId), eq(t.userBlocks.blockedId, inv.invitedBy)),
    and(eq(t.userBlocks.blockerId, inv.invitedBy), eq(t.userBlocks.blockedId, ctx.userId)),
  ));
  if (blocked.length) throw new AppError(400, "invalid_invite", "This invite code is invalid or has expired.");
  await db.insert(t.circleMemberships).values({ circleId: inv.circleId, userId: ctx.userId, role: inv.role, status: "active" })
    .onConflictDoUpdate({ target: [t.circleMemberships.circleId, t.circleMemberships.userId], set: { status: "active", role: inv.role } });
  await db.insert(t.sharingPermissions).values({ circleId: inv.circleId, userId: ctx.userId, precision: "paused" }).onConflictDoNothing();
  await db.update(t.invitations).set({ uses: inv.uses + 1 }).where(eq(t.invitations.id, inv.id));
  await db.insert(t.consentRecords).values({ userId: ctx.userId, kind: "circle_join", version: "1", granted: true, context: { circleId: inv.circleId } as never });
  const [p] = await db.select({ name: t.userProfiles.displayName }).from(t.userProfiles).where(eq(t.userProfiles.userId, ctx.userId));
  const others = await db.select({ id: t.circleMemberships.userId }).from(t.circleMemberships)
    .where(and(eq(t.circleMemberships.circleId, inv.circleId), eq(t.circleMemberships.status, "active")));
  await notify(db, { userIds: others.map((o) => o.id).filter((id) => id !== ctx.userId), type: "circle_invite", title: "New circle member", body: `${p?.name ?? "Someone"} joined your circle.`, scopes: { circle: inv.circleId } }, null, rt);
  return { circleId: inv.circleId, sharingPaused: true };
}

export async function removeMember(db: Db, ctx: AuthContext, circleId: string, userId: string) {
  if (userId === ctx.userId) {
    await db.update(t.circleMemberships).set({ status: "left" }).where(and(eq(t.circleMemberships.circleId, circleId), eq(t.circleMemberships.userId, ctx.userId)));
    return { left: true };
  }
  const role = await myRole(db, circleId, ctx.userId);
  const target = await myRole(db, circleId, userId);
  if (!target) throw notFound("Member");
  if (!canCircle(role, "remove_member", { targetRole: target })) throw forbidden();
  await db.update(t.circleMemberships).set({ status: "removed" }).where(and(eq(t.circleMemberships.circleId, circleId), eq(t.circleMemberships.userId, userId)));
  await audit(db, { actorId: ctx.userId, action: "circle.member_removed", targetKind: "user", targetId: userId, metadata: { circleId } });
  return { removed: true };
}

export async function blockUser(db: Db, ctx: AuthContext, userId: string) {
  if (userId === ctx.userId) throw new AppError(400, "bad_request", "You can't block yourself.");
  await db.insert(t.userBlocks).values({ blockerId: ctx.userId, blockedId: userId }).onConflictDoNothing();
  return { blocked: true };
}

/** Only the subject can change their own sharing. */
export async function setMySharing(db: Db, ctx: AuthContext, input: unknown) {
  const d = parse(sharingSettingsInput, input);
  if (!canEditSharing(ctx.userId, ctx.userId)) throw forbidden();
  if (!(await myRole(db, d.circleId, ctx.userId))) throw notFound("Circle");
  const vals = { precision: d.precision, shareSpeed: d.shareSpeed, shareBattery: d.shareBattery, expiresAt: d.expiresAt ? new Date(d.expiresAt) : null, updatedAt: new Date() };
  await db.insert(t.sharingPermissions).values({ circleId: d.circleId, userId: ctx.userId, ...vals })
    .onConflictDoUpdate({ target: [t.sharingPermissions.circleId, t.sharingPermissions.userId], set: vals });
  await db.insert(t.consentRecords).values({ userId: ctx.userId, kind: "location_sharing", version: "1", granted: d.precision !== "paused", context: { circleId: d.circleId, precision: d.precision } as never });
  return { saved: true };
}

export async function setHistoryConsent(db: Db, ctx: AuthContext, circleId: string, consent: unknown) {
  const c = z.boolean().parse(consent);
  await db.update(t.circleMemberships).set({ historyConsent: c }).where(and(eq(t.circleMemberships.circleId, circleId), eq(t.circleMemberships.userId, ctx.userId)));
  await db.insert(t.consentRecords).values({ userId: ctx.userId, kind: "history_sharing", version: "1", granted: c, context: { circleId } as never });
  return { saved: true };
}

/** Members + whatever location each one has chosen to share with this circle. */
export async function circleMembers(db: Db, ctx: AuthContext, circleId: string) {
  const mems = await db.select().from(t.circleMemberships).where(eq(t.circleMemberships.circleId, circleId));
  if (!mems.some((m) => m.userId === ctx.userId && m.status === "active")) throw notFound("Circle");
  const active = mems.filter((m) => m.status === "active");
  const ids = active.map((m) => m.userId);
  const [profiles, sharing, locs, blocks] = await Promise.all([
    db.select().from(t.userProfiles).where(inArray(t.userProfiles.userId, ids)),
    db.select().from(t.sharingPermissions).where(and(eq(t.sharingPermissions.circleId, circleId), inArray(t.sharingPermissions.userId, ids))),
    db.select({ userId: t.locationUpdates.userId, lat: lat(t.locationUpdates.point), lng: lng(t.locationUpdates.point), accuracyM: t.locationUpdates.accuracyM, speedMps: t.locationUpdates.speedMps, motion: t.locationUpdates.motion, battery: t.locationUpdates.battery, isCharging: t.locationUpdates.isCharging, address: t.locationUpdates.address, recordedAt: t.locationUpdates.recordedAt })
      .from(t.locationUpdates).where(inArray(t.locationUpdates.userId, ids)),
    db.select().from(t.userBlocks).where(or(inArray(t.userBlocks.blockerId, ids), inArray(t.userBlocks.blockedId, ids))),
  ]);
  const blocked = (a: string, b: string) => blocks.some((x) => x.blockerId === a && x.blockedId === b);
  return active.map((m) => {
    const prof = profiles.find((p) => p.userId === m.userId);
    const s = sharing.find((x) => x.userId === m.userId);
    const base = { userId: m.userId, displayName: prof?.displayName ?? "Member", avatarUrl: prof?.avatarUrl ?? null, role: m.role, isMe: m.userId === ctx.userId };
    if (m.userId === ctx.userId) return { ...base, sharing: s?.precision ?? "paused", location: null };
    const view = canViewLocation({
      viewerId: ctx.userId, subjectId: m.userId, circleId, memberships: mems,
      sharing: s ? { ...s, expiresAt: s.expiresAt?.toISOString() ?? null } : undefined, blocked,
    });
    if (!view.visible) return { ...base, sharing: "hidden" as const, hiddenReason: view.reason, location: null };
    const l = locs.find((x) => x.userId === m.userId);
    if (!l) return { ...base, sharing: view.precision, location: null, freshness: "unavailable" as const };
    const pos = view.precision === "approximate" ? coarsen({ lat: Number(l.lat), lng: Number(l.lng) }) : { lat: Number(l.lat), lng: Number(l.lng) };
    return {
      ...base,
      sharing: view.precision,
      freshness: classifyFreshness({ recordedAt: l.recordedAt.toISOString(), accuracy: l.accuracyM }),
      location: {
        ...pos,
        accuracyM: view.precision === "approximate" ? Math.max(l.accuracyM, 1100) : l.accuracyM,
        address: view.precision === "approximate" ? null : l.address,
        motion: l.motion,
        speedMps: view.speed ? l.speedMps : null,
        battery: view.battery ? l.battery : null,
        isCharging: view.battery ? l.isCharging : null,
        recordedAt: l.recordedAt.toISOString(),
      },
    };
  });
}

export async function memberHistory(db: Db, ctx: AuthContext, circleId: string, subjectId: string, sinceHours = 24) {
  const mems = await db.select().from(t.circleMemberships).where(and(eq(t.circleMemberships.circleId, circleId), inArray(t.circleMemberships.userId, [ctx.userId, subjectId]), eq(t.circleMemberships.status, "active")));
  const viewer = mems.find((m) => m.userId === ctx.userId);
  const subject = mems.find((m) => m.userId === subjectId);
  if (!viewer || !subject) throw notFound("Member");
  if (ctx.userId !== subjectId && (!canCircle(viewer.role, "view_trip_history") || !subject.historyConsent)) {
    throw forbidden("This member hasn't chosen to share location history with this circle.");
  }
  return db.select({ lat: lat(t.locationHistory.point), lng: lng(t.locationHistory.point), recordedAt: t.locationHistory.recordedAt, speedMps: t.locationHistory.speedMps, motion: t.locationHistory.motion })
    .from(t.locationHistory).where(and(eq(t.locationHistory.userId, subjectId), gt(t.locationHistory.recordedAt, new Date(Date.now() - Math.min(sinceHours, 24 * 30) * 3600_000))))
    .orderBy(t.locationHistory.recordedAt).limit(5000);
}
