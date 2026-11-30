import { and, eq, gt, inArray, isNull, ne, or } from "drizzle-orm";
import type { Db } from "@around-you/database";
import { tables as t } from "@around-you/database";
import { inviteCode, sha256 } from "@around-you/authentication";
import { SHARE_PERMISSIONS } from "@around-you/camera-engine";
import { z } from "zod";
import { AppError, audit, forbidden, notFound, parse, type AuthContext, type Mailer } from "./core";

/**
 * Connected households: trusted links between two homes (e.g. siblings).
 * Connecting never shares anything by itself — each owner then chooses,
 * camera by camera, what the other household can see and do.
 */

const INVITE_TTL_DAYS = 7;

type Conn = typeof t.householdConnections.$inferSelect;
const otherSide = (c: Conn, me: string) => (c.ownerId === me ? c.memberUserId : c.ownerId);

async function displayNames(db: Db, ids: string[]) {
  if (!ids.length) return new Map<string, { name: string; avatarUrl: string | null }>();
  const rows = await db.select({ id: t.userProfiles.userId, name: t.userProfiles.displayName, avatarUrl: t.userProfiles.avatarUrl }).from(t.userProfiles).where(inArray(t.userProfiles.userId, ids));
  return new Map(rows.map((r) => [r.id, { name: r.name, avatarUrl: r.avatarUrl }]));
}

/** How a connection is labelled from MY side: my own label if I sent the invite, otherwise "<Name>'s Home". */
function labelFor(c: Conn, me: string, names: Map<string, { name: string }>) {
  if (c.ownerId === me) return { name: c.name, city: c.city };
  const inviter = names.get(c.ownerId)?.name ?? "Family";
  return { name: `${inviter.split(" ")[0]}'s Home`, city: null as string | null };
}

export async function createConnection(db: Db, ctx: AuthContext, mailer: Mailer, appUrl: string, input: unknown) {
  const d = parse(z.object({
    name: z.string().trim().min(1).max(60),
    city: z.string().trim().max(80).optional(),
    contact: z.string().trim().min(3).max(254),
  }), input);
  const isEmail = z.string().email().safeParse(d.contact).success;
  const isPhone = /^\+?[0-9 ()-]{7,20}$/.test(d.contact);
  if (!isEmail && !isPhone) throw new AppError(422, "validation_error", "Enter an email address or mobile number.");
  const code = inviteCode(8);
  const [c] = await db.insert(t.householdConnections).values({
    ownerId: ctx.userId, name: d.name, city: d.city || null,
    inviteEmail: isEmail ? d.contact.toLowerCase() : null, invitePhone: isPhone && !isEmail ? d.contact : null,
    codeHash: sha256(code), codeExpiresAt: new Date(Date.now() + INVITE_TTL_DAYS * 86_400_000),
  }).returning({ id: t.householdConnections.id });
  let emailed = false;
  if (isEmail) {
    const [me] = await db.select({ name: t.userProfiles.displayName }).from(t.userProfiles).where(eq(t.userProfiles.userId, ctx.userId));
    await mailer.send(d.contact, `${me?.name ?? "Someone"} invited your home to Around You`,
      `${me?.name ?? "A family member"} wants to connect households on Around You so you can look out for each other.\n\n` +
      `Your invite code: ${code}\nOpen Around You → Cameras → Connect another household → "I have a code", or visit ${appUrl}/invite?household=${code}\n\n` +
      `Connecting shares nothing on its own — each of you chooses which cameras to share. The code expires in ${INVITE_TTL_DAYS} days.`);
    emailed = true;
  }
  await audit(db, { actorId: ctx.userId, action: "household.invite_created", targetKind: "household_connection", targetId: c!.id });
  // Phone invites: SMS isn't enabled, so the app opens the share sheet with this code.
  return { id: c!.id, code, emailed, expiresInDays: INVITE_TTL_DAYS };
}

export async function acceptConnection(db: Db, ctx: AuthContext, input: unknown) {
  const code = parse(z.string().trim().toUpperCase().regex(/^[A-Z0-9]{6,12}$/), (input as { code?: unknown })?.code);
  const [c] = await db.select().from(t.householdConnections)
    .where(and(eq(t.householdConnections.codeHash, sha256(code)), eq(t.householdConnections.status, "pending"), gt(t.householdConnections.codeExpiresAt, new Date())));
  if (!c) throw new AppError(400, "invalid_invite", "This household code is invalid or has expired.");
  if (c.ownerId === ctx.userId) throw new AppError(400, "invalid_invite", "You can't connect to your own household.");
  if (c.inviteEmail) {
    const [u] = await db.select({ email: t.users.email }).from(t.users).where(eq(t.users.id, ctx.userId));
    if (u?.email.toLowerCase() !== c.inviteEmail) throw new AppError(400, "invalid_invite", "This invite was sent to a different email.");
  }
  const existing = await db.select().from(t.householdConnections).where(and(eq(t.householdConnections.status, "active"), or(
    and(eq(t.householdConnections.ownerId, c.ownerId), eq(t.householdConnections.memberUserId, ctx.userId)),
    and(eq(t.householdConnections.ownerId, ctx.userId), eq(t.householdConnections.memberUserId, c.ownerId)),
  )));
  if (existing.length) throw new AppError(409, "already_connected", "Your households are already connected.");
  await db.update(t.householdConnections).set({ memberUserId: ctx.userId, status: "active", acceptedAt: new Date(), codeHash: null }).where(eq(t.householdConnections.id, c.id));
  await db.insert(t.consentRecords).values({ userId: ctx.userId, kind: "household_connection", version: "1", granted: true, context: { connectionId: c.id } as never });
  await audit(db, { actorId: ctx.userId, action: "household.connected", targetKind: "household_connection", targetId: c.id });
  return { connected: true, connectionId: c.id };
}

async function myConnections(db: Db, me: string) {
  return db.select().from(t.householdConnections).where(and(
    ne(t.householdConnections.status, "revoked"),
    or(eq(t.householdConnections.ownerId, me), eq(t.householdConnections.memberUserId, me)),
  ));
}

/** "Household privacy" screen. */
export async function privacyOverview(db: Db, ctx: AuthContext) {
  const [me] = await db.select({ paused: t.users.cameraSharingPausedAt }).from(t.users).where(eq(t.users.id, ctx.userId));
  const conns = await myConnections(db, ctx.userId);
  const others = conns.map((c) => otherSide(c, ctx.userId)).filter((x): x is string => !!x);
  const names = await displayNames(db, [...others, ...conns.map((c) => c.ownerId)]);
  const myCams = await db.select({ id: t.cameras.id }).from(t.cameras).where(eq(t.cameras.ownerId, ctx.userId));
  const grants = myCams.length && others.length
    ? await db.select({ userId: t.cameraAccessPermissions.userId, until: t.cameraAccessPermissions.validUntil }).from(t.cameraAccessPermissions)
        .where(and(inArray(t.cameraAccessPermissions.cameraId, myCams.map((c) => c.id)), inArray(t.cameraAccessPermissions.userId, others), isNull(t.cameraAccessPermissions.revokedAt)))
    : [];
  const live = grants.filter((g) => !g.until || g.until > new Date());
  const households = conns.map((c) => {
    const other = otherSide(c, ctx.userId);
    const label = labelFor(c, ctx.userId, names);
    const shared = other ? live.filter((g) => g.userId === other).length : 0;
    return {
      id: c.id, name: label.name, city: label.city, status: c.status as "pending" | "active",
      otherUserId: other, sharedCameraCount: shared,
      sharing: c.status === "pending" ? "invite_pending" : me?.paused ? "paused" : shared > 0 ? "active" : "nothing_shared",
    };
  });
  const activelySharedWith = households.filter((h) => h.sharing === "active").length;
  return { paused: !!me?.paused, activelySharedWith, households };
}

export async function setSharingPaused(db: Db, ctx: AuthContext, input: unknown) {
  const { paused } = parse(z.object({ paused: z.boolean() }), input);
  await db.update(t.users).set({ cameraSharingPausedAt: paused ? new Date() : null }).where(eq(t.users.id, ctx.userId));
  await audit(db, { actorId: ctx.userId, action: paused ? "household.sharing_paused" : "household.sharing_resumed" });
  return { paused };
}

/** Revoke: ends the connection and removes every grant between the two households (both directions). */
export async function revokeConnection(db: Db, ctx: AuthContext, connectionId: string) {
  const [c] = await db.select().from(t.householdConnections).where(eq(t.householdConnections.id, connectionId));
  if (!c || (c.ownerId !== ctx.userId && c.memberUserId !== ctx.userId)) throw notFound("Household");
  await db.update(t.householdConnections).set({ status: "revoked", codeHash: null }).where(eq(t.householdConnections.id, c.id));
  const other = otherSide(c, ctx.userId);
  if (other) {
    for (const [owner, viewer] of [[ctx.userId, other], [other, ctx.userId]] as const) {
      const cams = await db.select({ id: t.cameras.id }).from(t.cameras).where(eq(t.cameras.ownerId, owner));
      if (cams.length) await db.update(t.cameraAccessPermissions).set({ revokedAt: new Date() })
        .where(and(eq(t.cameraAccessPermissions.userId, viewer), inArray(t.cameraAccessPermissions.cameraId, cams.map((x) => x.id)), isNull(t.cameraAccessPermissions.revokedAt)));
    }
  }
  await audit(db, { actorId: ctx.userId, action: "household.revoked", targetKind: "household_connection", targetId: c.id });
  return { revoked: true };
}

/** "Connected homes" screen: my home + homes that share cameras with me. */
export async function connectedHomes(db: Db, ctx: AuthContext) {
  const props = await db.select({ id: t.properties.id, name: t.properties.name }).from(t.properties).where(eq(t.properties.ownerId, ctx.userId));
  const myCams = await db.select({ id: t.cameras.id, name: t.cameras.name, room: t.cameras.room, status: t.cameras.status, privacyMode: t.cameras.privacyMode, propertyId: t.cameras.propertyId })
    .from(t.cameras).where(eq(t.cameras.ownerId, ctx.userId));
  const grants = (await db.select({ cameraId: t.cameraAccessPermissions.cameraId, permissions: t.cameraAccessPermissions.permissions, until: t.cameraAccessPermissions.validUntil })
    .from(t.cameraAccessPermissions).where(and(eq(t.cameraAccessPermissions.userId, ctx.userId), isNull(t.cameraAccessPermissions.revokedAt))))
    .filter((g) => !g.until || g.until > new Date());
  const shared = grants.length
    ? await db.select({ id: t.cameras.id, name: t.cameras.name, status: t.cameras.status, privacyMode: t.cameras.privacyMode, ownerId: t.cameras.ownerId }).from(t.cameras).where(inArray(t.cameras.id, grants.map((g) => g.cameraId)))
    : [];
  const ownerIds = [...new Set(shared.map((c) => c.ownerId))];
  const conns = await myConnections(db, ctx.userId);
  const connOwners = conns.map((c) => otherSide(c, ctx.userId)).filter((x): x is string => !!x);
  const allOwners = [...new Set([...ownerIds, ...connOwners])];
  const [names, ownersPaused] = await Promise.all([
    displayNames(db, [...allOwners, ...conns.map((c) => c.ownerId)]),
    allOwners.length ? db.select({ id: t.users.id, paused: t.users.cameraSharingPausedAt }).from(t.users).where(inArray(t.users.id, allOwners)) : Promise.resolve([]),
  ]);
  const mine = {
    kind: "mine" as const, name: props[0]?.name === "Home" || !props[0] ? "My Home" : props[0].name, role: "Owner",
    cameras: myCams.map((c) => ({ id: c.id, name: c.name, status: c.status, privacyMode: c.privacyMode, permissions: null as string[] | null })),
  };
  const others = allOwners.map((owner) => {
    const conn = conns.find((c) => otherSide(c, ctx.userId) === owner && c.status === "active");
    const label = conn ? labelFor(conn, ctx.userId, names) : { name: `${(names.get(owner)?.name ?? "Family").split(" ")[0]}'s Home`, city: null };
    const cams = shared.filter((c) => c.ownerId === owner);
    const paused = !!ownersPaused.find((o) => o.id === owner)?.paused;
    return {
      kind: "shared" as const, ownerId: owner, connectionId: conn?.id ?? null, name: label.name, city: label.city,
      sharingPaused: paused,
      cameras: paused ? [] : cams.map((c) => ({ id: c.id, name: c.name, status: c.status, privacyMode: c.privacyMode, permissions: grants.find((g) => g.cameraId === c.id)?.permissions ?? [] })),
      sharedCameraCount: cams.length,
    };
  });
  return { homes: [mine, ...others] };
}

/* ---------------- Per-camera sharing settings ---------------- */

const DURATIONS = { "1h": 3600_000, "24h": 86_400_000, "7d": 7 * 86_400_000, forever: null } as const;
const sharingInput = z.object({
  mode: z.enum(["only_me", "circle", "selected"]),
  userIds: z.array(z.string().uuid()).max(50).default([]),
  permissions: z.array(z.enum(SHARE_PERMISSIONS)).min(1).max(5),
  duration: z.enum(["1h", "24h", "7d", "forever"]),
});

/** People you can share a camera with: your circle members + connected households. */
async function shareablePeople(db: Db, me: string) {
  const myCircles = await db.select({ c: t.circleMemberships.circleId }).from(t.circleMemberships).where(and(eq(t.circleMemberships.userId, me), eq(t.circleMemberships.status, "active")));
  const circleUsers = myCircles.length
    ? (await db.select({ u: t.circleMemberships.userId }).from(t.circleMemberships).where(and(inArray(t.circleMemberships.circleId, myCircles.map((c) => c.c)), eq(t.circleMemberships.status, "active"), ne(t.circleMemberships.userId, me)))).map((r) => r.u)
    : [];
  const conns = (await myConnections(db, me)).filter((c) => c.status === "active");
  const householdUsers = conns.map((c) => otherSide(c, me)).filter((x): x is string => !!x);
  const blocks = await db.select().from(t.userBlocks).where(or(eq(t.userBlocks.blockerId, me), eq(t.userBlocks.blockedId, me)));
  const blocked = new Set(blocks.flatMap((b) => [b.blockerId, b.blockedId]).filter((x) => x !== me));
  return { circle: new Set(circleUsers.filter((u) => !blocked.has(u))), household: new Set(householdUsers.filter((u) => !blocked.has(u))), conns };
}

export async function getCameraSharing(db: Db, ctx: AuthContext, cameraId: string) {
  const [cam] = await db.select().from(t.cameras).where(eq(t.cameras.id, cameraId));
  if (!cam || cam.ownerId !== ctx.userId) throw notFound("Camera");
  const { circle, household, conns } = await shareablePeople(db, ctx.userId);
  const ids = [...new Set([...circle, ...household])];
  const names = await displayNames(db, ids);
  const grants = await db.select().from(t.cameraAccessPermissions).where(and(eq(t.cameraAccessPermissions.cameraId, cameraId), isNull(t.cameraAccessPermissions.revokedAt)));
  const active = new Set(grants.filter((g) => !g.validUntil || g.validUntil > new Date()).map((g) => g.userId));
  const [me] = await db.select({ paused: t.users.cameraSharingPausedAt }).from(t.users).where(eq(t.users.id, ctx.userId));
  const exp = cam.shareExpiresAt;
  return {
    camera: { id: cam.id, name: cam.name, status: cam.status },
    mode: cam.shareMode as "only_me" | "circle" | "selected",
    permissions: cam.sharePermissions,
    expiresAt: exp?.toISOString() ?? null,
    pausedAll: !!me?.paused,
    people: ids.map((id) => {
      const conn = conns.find((c) => otherSide(c, ctx.userId) === id);
      return {
        userId: id, name: names.get(id)?.name ?? "Member", avatarUrl: names.get(id)?.avatarUrl ?? null,
        relation: household.has(id) ? "household" : "circle",
        householdName: conn ? labelFor(conn, ctx.userId, names).name : null,
        selected: active.has(id),
      };
    }),
    sharedWithCount: active.size,
  };
}

export async function setCameraSharing(db: Db, ctx: AuthContext, cameraId: string, input: unknown) {
  const d = parse(sharingInput, input);
  const [cam] = await db.select().from(t.cameras).where(eq(t.cameras.id, cameraId));
  if (!cam || cam.ownerId !== ctx.userId) throw notFound("Camera");
  const { circle, household } = await shareablePeople(db, ctx.userId);
  const allowed = new Set([...circle, ...household]);
  let targets: string[] = [];
  if (d.mode === "circle") targets = [...circle];
  if (d.mode === "selected") {
    const bad = d.userIds.filter((u) => !allowed.has(u));
    if (bad.length) throw forbidden("You can only share with your circle members or connected households.");
    targets = d.userIds;
  }
  const ms = DURATIONS[d.duration];
  const until = ms ? new Date(Date.now() + ms) : null;
  const now = new Date();
  await db.update(t.cameras).set({ shareMode: d.mode, sharePermissions: d.permissions, shareExpiresAt: until }).where(eq(t.cameras.id, cameraId));
  // Revoke everyone not in the new target set…
  const existing = await db.select().from(t.cameraAccessPermissions).where(and(eq(t.cameraAccessPermissions.cameraId, cameraId), isNull(t.cameraAccessPermissions.revokedAt)));
  const toRevoke = existing.filter((g) => !targets.includes(g.userId)).map((g) => g.userId);
  if (toRevoke.length) await db.update(t.cameraAccessPermissions).set({ revokedAt: now }).where(and(eq(t.cameraAccessPermissions.cameraId, cameraId), inArray(t.cameraAccessPermissions.userId, toRevoke)));
  // …and upsert the targets with the chosen permissions and duration.
  for (const userId of targets) {
    await db.insert(t.cameraAccessPermissions).values({ cameraId, userId, role: "viewer", permissions: d.permissions, grantedBy: ctx.userId, validUntil: until })
      .onConflictDoUpdate({ target: [t.cameraAccessPermissions.cameraId, t.cameraAccessPermissions.userId], set: { role: "viewer", permissions: d.permissions, validUntil: until, revokedAt: null } });
  }
  await audit(db, { actorId: ctx.userId, action: "camera.sharing_updated", targetKind: "camera", targetId: cameraId, metadata: { mode: d.mode, count: targets.length, permissions: d.permissions, duration: d.duration } });
  return { sharedWith: targets.length, expiresAt: until?.toISOString() ?? null };
}
