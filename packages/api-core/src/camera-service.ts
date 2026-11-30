import { and, desc, eq, gt, inArray, isNull, or } from "drizzle-orm";
import { SignJWT, jwtVerify } from "jose";
import type { Db } from "@around-you/database";
import { tables as t } from "@around-you/database";
import { encryptField, randomToken, safeEqual, sha256 } from "@around-you/authentication";
import { BRANDS, authorizeCamera, isPrivateLanHost, planRetention, searchBrands, statusLabel, type CameraAction, type CameraGrant } from "@around-you/camera-engine";
import { addCameraManualInput, cameraCapability } from "@around-you/shared-types";
import { z } from "zod";
import { AppError, audit, forbidden, notFound, parse, unauthorized, type AuthContext, type Config } from "./core";
import { notify, type RealtimePublisher } from "./notify-service";
import type { PushProvider } from "@around-you/notifications";

export function compatibility(q?: string) {
  return searchBrands(q ?? "").map((b) => ({ ...b, statusLabel: statusLabel(b.status) }));
}

/* ---------------- Properties ---------------- */

export async function createProperty(db: Db, ctx: AuthContext, input: unknown) {
  const d = parse(z.object({ name: z.string().trim().min(1).max(60), address: z.string().max(200).optional() }), input);
  const [p] = await db.insert(t.properties).values({ ownerId: ctx.userId, name: d.name, address: d.address ?? null }).returning({ id: t.properties.id, name: t.properties.name });
  return p!;
}
export const listProperties = (db: Db, ctx: AuthContext) =>
  db.select({ id: t.properties.id, name: t.properties.name, address: t.properties.address }).from(t.properties).where(eq(t.properties.ownerId, ctx.userId));

/* ---------------- Home Bridge pairing ---------------- */

export async function startBridgePairing(db: Db, ctx: AuthContext, input: unknown) {
  const d = parse(z.object({ name: z.string().trim().min(1).max(60).default("Home Bridge"), propertyId: z.string().uuid().optional() }), input ?? {});
  if (d.propertyId) {
    const [p] = await db.select().from(t.properties).where(and(eq(t.properties.id, d.propertyId), eq(t.properties.ownerId, ctx.userId)));
    if (!p) throw notFound("Property");
  }
  const code = Array.from({ length: 8 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");
  const [b] = await db.insert(t.homeBridges).values({
    ownerId: ctx.userId, propertyId: d.propertyId ?? null, name: d.name, secretHash: sha256(randomToken()), // placeholder until paired
    pairingCodeHash: sha256(code), pairingExpiresAt: new Date(Date.now() + 15 * 60_000),
  }).returning({ id: t.homeBridges.id });
  return { bridgeId: b!.id, pairingCode: code, expiresInMinutes: 15 };
}

/** Called by the bridge software. Returns its long-lived secret exactly once. */
export async function completeBridgePairing(db: Db, input: unknown) {
  const d = parse(z.object({ pairingCode: z.string().trim().toUpperCase().length(8), version: z.string().max(40) }), input);
  const [b] = await db.select().from(t.homeBridges)
    .where(and(eq(t.homeBridges.pairingCodeHash, sha256(d.pairingCode)), gt(t.homeBridges.pairingExpiresAt, new Date()), isNull(t.homeBridges.revokedAt))).limit(1);
  if (!b) throw new AppError(400, "invalid_pairing", "Pairing code is invalid or expired. Create a new one in the app.");
  const secret = randomToken(32);
  await db.update(t.homeBridges).set({ secretHash: sha256(secret), pairingCodeHash: null, pairingExpiresAt: null, version: d.version, lastSeenAt: new Date() }).where(eq(t.homeBridges.id, b.id));
  await audit(db, { actorId: b.ownerId, action: "bridge.paired", targetKind: "bridge", targetId: b.id });
  return { bridgeId: b.id, bridgeSecret: secret };
}

export async function authenticateBridge(db: Db, bridgeId: string | null, authorization: string | null) {
  const secret = authorization?.startsWith("Bridge ") ? authorization.slice(7) : null;
  if (!bridgeId || !secret || !/^[0-9a-f-]{36}$/i.test(bridgeId)) throw unauthorized("Bridge credentials missing");
  const [b] = await db.select().from(t.homeBridges).where(eq(t.homeBridges.id, bridgeId)).limit(1);
  if (!b || b.revokedAt || b.pairingCodeHash || !safeEqual(b.secretHash, sha256(secret))) throw unauthorized("Bridge not authorized");
  await db.update(t.homeBridges).set({ lastSeenAt: new Date() }).where(eq(t.homeBridges.id, b.id));
  return { bridgeId: b.id, ownerId: b.ownerId };
}

export async function revokeBridge(db: Db, ctx: AuthContext, bridgeId: string) {
  const r = await db.update(t.homeBridges).set({ revokedAt: new Date() }).where(and(eq(t.homeBridges.id, bridgeId), eq(t.homeBridges.ownerId, ctx.userId))).returning({ id: t.homeBridges.id });
  if (!r.length) throw notFound("Bridge");
  await audit(db, { actorId: ctx.userId, action: "bridge.revoked", targetKind: "bridge", targetId: bridgeId });
  return { revoked: true };
}

export const listBridges = (db: Db, ctx: AuthContext) =>
  db.select({ id: t.homeBridges.id, name: t.homeBridges.name, version: t.homeBridges.version, lastSeenAt: t.homeBridges.lastSeenAt, paired: isNull(t.homeBridges.pairingCodeHash) as never })
    .from(t.homeBridges).where(and(eq(t.homeBridges.ownerId, ctx.userId), isNull(t.homeBridges.revokedAt)));

/* ---------------- Cameras ---------------- */

/** Reference rows come from the registry; ensure one exists even if the seed script hasn't run. */
async function ensureManufacturer(db: Db, id: string) {
  const b = BRANDS.find((x) => x.id === id);
  if (!b) throw new AppError(400, "unknown_brand", "Unknown camera brand");
  await db.insert(t.cameraManufacturers).values({ id: b.id, name: b.name, status: b.status, methods: b.methods, notes: b.notes, docsUrl: b.docsUrl ?? null }).onConflictDoNothing();
}

export async function addManualCamera(db: Db, cfg: Config, ctx: AuthContext, input: unknown) {
  const d = parse(addCameraManualInput, input);
  if (!isPrivateLanHost(d.host)) throw new AppError(400, "public_host", "Cameras must be on your home network. Public IP addresses aren't allowed — never expose camera ports to the internet.");
  const [bridge] = await db.select().from(t.homeBridges).where(and(eq(t.homeBridges.id, d.homeBridgeId), eq(t.homeBridges.ownerId, ctx.userId), isNull(t.homeBridges.revokedAt)));
  if (!bridge) throw notFound("Home Bridge");
  const [prop] = await db.select().from(t.properties).where(and(eq(t.properties.id, d.propertyId), eq(t.properties.ownerId, ctx.userId)));
  if (!prop) throw notFound("Property");
  const key = cfg.encryptionKeys[cfg.activeKeyId];
  if ((d.username || d.password) && !key) throw new AppError(500, "no_encryption_key", "Server encryption key not configured.");
  await ensureManufacturer(db, "generic_onvif");
  const [cam] = await db.insert(t.cameras).values({ ownerId: ctx.userId, propertyId: d.propertyId, manufacturerId: "generic_onvif", name: d.name, room: d.room ?? null, status: "unknown" }).returning({ id: t.cameras.id });
  await db.insert(t.cameraConnections).values({
    cameraId: cam!.id, method: d.method, bridgeId: d.homeBridgeId, host: d.host, port: d.port ?? null, path: d.path ?? null,
    secretsEnc: d.username || d.password ? encryptField(JSON.stringify({ username: d.username ?? "", password: d.password ?? "" }), key!, cfg.activeKeyId) : null,
  });
  await audit(db, { actorId: ctx.userId, action: "camera.added", targetKind: "camera", targetId: cam!.id, metadata: { method: d.method } });
  return { cameraId: cam!.id, status: "awaiting_bridge_verification", note: "Your Home Bridge will test the connection and detect what this camera supports." };
}

async function cameraWithGrants(db: Db, cameraId: string) {
  const [cam] = await db.select().from(t.cameras).where(eq(t.cameras.id, cameraId));
  if (!cam) throw notFound("Camera");
  const grants = (await db.select().from(t.cameraAccessPermissions).where(eq(t.cameraAccessPermissions.cameraId, cameraId))).map((g): CameraGrant => ({
    userId: g.userId, cameraId: g.cameraId, role: g.role, validFrom: g.validFrom?.toISOString() ?? null, validUntil: g.validUntil?.toISOString() ?? null, revokedAt: g.revokedAt?.toISOString() ?? null, permissions: g.permissions,
  }));
  const [owner] = await db.select({ paused: t.users.cameraSharingPausedAt }).from(t.users).where(eq(t.users.id, cam.ownerId));
  return { cam, grants, ownerSharingPaused: !!owner?.paused };
}

export async function requireCameraAccess(db: Db, ctx: AuthContext, cameraId: string, action: CameraAction) {
  const { cam, grants, ownerSharingPaused } = await cameraWithGrants(db, cameraId);
  const d = authorizeCamera({ userId: ctx.userId, cameraId, cameraOwnerId: cam.ownerId, privacyModeOn: cam.privacyMode, ownerSharingPaused, isPlatformAdmin: ctx.roles.some((r) => r.startsWith("admin:")) }, action, grants);
  if (!d.allow) {
    if (d.reason === "no_grant" || d.reason === "admin_no_feed_access" || d.reason === "revoked" || d.reason === "expired") throw notFound("Camera"); // don't reveal existence
    throw forbidden(d.reason === "privacy_mode" ? "Privacy mode is on for this camera." : d.reason === "sharing_paused" ? "Camera sharing is temporarily paused by the owner." : "You don't have permission for that.");
  }
  return cam;
}

export async function listCameras(db: Db, ctx: AuthContext) {
  const shared = await db.select({ cameraId: t.cameraAccessPermissions.cameraId, permissions: t.cameraAccessPermissions.permissions }).from(t.cameraAccessPermissions)
    .where(and(eq(t.cameraAccessPermissions.userId, ctx.userId), isNull(t.cameraAccessPermissions.revokedAt), or(isNull(t.cameraAccessPermissions.validUntil), gt(t.cameraAccessPermissions.validUntil, new Date()))));
  const ids = shared.map((s) => s.cameraId);
  const cams = await db.select({ id: t.cameras.id, name: t.cameras.name, room: t.cameras.room, ownerId: t.cameras.ownerId, propertyId: t.cameras.propertyId, manufacturerId: t.cameras.manufacturerId, status: t.cameras.status, privacyMode: t.cameras.privacyMode, batteryPct: t.cameras.batteryPct, lastSeenAt: t.cameras.lastSeenAt })
    .from(t.cameras).where(ids.length ? or(eq(t.cameras.ownerId, ctx.userId), inArray(t.cameras.id, ids)) : eq(t.cameras.ownerId, ctx.userId));
  const caps = cams.length ? await db.select().from(t.cameraCapabilities).where(inArray(t.cameraCapabilities.cameraId, cams.map((c) => c.id))) : [];
  const ownerIds = [...new Set(cams.map((c) => c.ownerId).filter((o) => o !== ctx.userId))];
  const owners = ownerIds.length ? await db.select({ id: t.users.id, paused: t.users.cameraSharingPausedAt }).from(t.users).where(inArray(t.users.id, ownerIds)) : [];
  return cams.map((c) => {
    const isOwner = c.ownerId === ctx.userId;
    return {
      ...c, isOwner,
      capabilities: caps.filter((x) => x.cameraId === c.id).map((x) => x.capability),
      /** null for your own cameras (you can do everything) */
      permissions: isOwner ? null : shared.find((x) => x.cameraId === c.id)?.permissions ?? [],
      sharingPaused: !isOwner && !!owners.find((o) => o.id === c.ownerId)?.paused,
    };
  });
}

export async function updateCamera(db: Db, ctx: AuthContext, cameraId: string, input: unknown) {
  const d = parse(z.object({ name: z.string().trim().min(1).max(60).optional(), room: z.string().max(40).nullable().optional(), privacyMode: z.boolean().optional(), propertyId: z.string().uuid().optional() }), input);
  await requireCameraAccess(db, ctx, cameraId, "configure");
  await db.update(t.cameras).set(d).where(eq(t.cameras.id, cameraId));
  if (d.privacyMode !== undefined) await audit(db, { actorId: ctx.userId, action: d.privacyMode ? "camera.privacy_on" : "camera.privacy_off", targetKind: "camera", targetId: cameraId });
  return { saved: true };
}

export async function deleteCamera(db: Db, ctx: AuthContext, cameraId: string) {
  await requireCameraAccess(db, ctx, cameraId, "delete");
  await db.delete(t.cameras).where(eq(t.cameras.id, cameraId));
  await audit(db, { actorId: ctx.userId, action: "camera.deleted", targetKind: "camera", targetId: cameraId });
  return { deleted: true };
}

export async function shareCamera(db: Db, ctx: AuthContext, cameraId: string, input: unknown) {
  const d = parse(z.object({ email: z.string().email(), role: z.enum(["manager", "viewer"]), validUntil: z.string().datetime({ offset: true }).nullable().default(null) }), input);
  await requireCameraAccess(db, ctx, cameraId, "share");
  const [u] = await db.select({ id: t.users.id }).from(t.users).where(and(eq(t.users.email, d.email.toLowerCase()), isNull(t.users.deletedAt)));
  if (!u) return { shared: false, note: "If that person has an Around You account, they'll get access." }; // no enumeration
  const permissions = d.role === "manager" ? ["live_view", "recordings", "two_way_audio", "motion_alerts", "download"] : ["live_view", "recordings", "motion_alerts"];
  await db.insert(t.cameraAccessPermissions).values({ cameraId, userId: u.id, role: d.role, permissions, grantedBy: ctx.userId, validUntil: d.validUntil ? new Date(d.validUntil) : null })
    .onConflictDoUpdate({ target: [t.cameraAccessPermissions.cameraId, t.cameraAccessPermissions.userId], set: { role: d.role, permissions, validUntil: d.validUntil ? new Date(d.validUntil) : null, revokedAt: null } });
  await audit(db, { actorId: ctx.userId, action: "camera.shared", targetKind: "camera", targetId: cameraId, metadata: { role: d.role } });
  return { shared: true, note: "If that person has an Around You account, they'll get access." };
}

export async function revokeCameraShare(db: Db, ctx: AuthContext, cameraId: string, userId: string) {
  await requireCameraAccess(db, ctx, cameraId, "share");
  await db.update(t.cameraAccessPermissions).set({ revokedAt: new Date() }).where(and(eq(t.cameraAccessPermissions.cameraId, cameraId), eq(t.cameraAccessPermissions.userId, userId)));
  return { revoked: true };
}

/** Short-lived token the camera-gateway accepts. The gateway never trusts the client otherwise. */
export async function createLiveTicket(db: Db, cfg: Config, ctx: AuthContext, cameraId: string, gatewaySecret: string) {
  const cam = await requireCameraAccess(db, ctx, cameraId, "view_live");
  const [conn] = await db.select({ bridgeId: t.cameraConnections.bridgeId, method: t.cameraConnections.method }).from(t.cameraConnections).where(eq(t.cameraConnections.cameraId, cameraId));
  if (!conn?.bridgeId) throw new AppError(409, "no_live_path", "This camera has no live-view path yet.");
  if (!gatewaySecret || gatewaySecret.length < 32) throw new AppError(503, "gateway_not_configured", "Live view relay is not configured on this server.");
  const ticket = await new SignJWT({ cam: cam.id, bridge: conn.bridgeId })
    .setProtectedHeader({ alg: "HS256" }).setSubject(ctx.userId).setAudience("camera-gateway").setIssuedAt().setExpirationTime("60s")
    .sign(new TextEncoder().encode(gatewaySecret));
  await audit(db, { actorId: ctx.userId, action: "camera.live_view", targetKind: "camera", targetId: cameraId });
  return { ticket, expiresInSec: 60 };
}

export async function verifyLiveTicket(ticket: string, gatewaySecret: string) {
  const { payload } = await jwtVerify(ticket, new TextEncoder().encode(gatewaySecret), { audience: "camera-gateway", algorithms: ["HS256"] });
  return { userId: String(payload.sub), cameraId: String(payload.cam), bridgeId: String(payload.bridge) };
}

export async function cameraEvents(db: Db, ctx: AuthContext, cameraId: string) {
  await requireCameraAccess(db, ctx, cameraId, "view_recordings");
  return db.select().from(t.cameraEvents).where(eq(t.cameraEvents.cameraId, cameraId)).orderBy(desc(t.cameraEvents.occurredAt)).limit(100);
}

export async function cameraRecordings(db: Db, ctx: AuthContext, cameraId: string) {
  await requireCameraAccess(db, ctx, cameraId, "view_recordings");
  return db.select({ id: t.recordings.id, kind: t.recordings.kind, startedAt: t.recordings.startedAt, endedAt: t.recordings.endedAt, bytes: t.recordings.bytes, locked: t.recordings.locked })
    .from(t.recordings).where(and(eq(t.recordings.cameraId, cameraId), isNull(t.recordings.deletedAt))).orderBy(desc(t.recordings.startedAt)).limit(200);
}

/* ---------------- Bridge → cloud reports ---------------- */

const bridgeReport = z.object({
  cameras: z.array(z.object({
    cameraId: z.string().uuid(), status: z.enum(["online", "offline"]), batteryPct: z.number().int().min(0).max(100).nullable().optional(),
    verifiedCapabilities: z.array(cameraCapability).optional(), lastError: z.string().max(300).nullable().optional(),
  })).max(200).default([]),
  events: z.array(z.object({ cameraId: z.string().uuid(), kind: z.enum(["motion", "person", "vehicle", "animal", "package", "doorbell"]), occurredAt: z.string().datetime({ offset: true }), zone: z.string().max(40).optional(), snapshotRef: z.string().max(200).optional() })).max(500).default([]),
  recordings: z.array(z.object({ cameraId: z.string().uuid(), kind: z.enum(["event", "continuous"]), startedAt: z.string().datetime({ offset: true }), endedAt: z.string().datetime({ offset: true }), bytes: z.number().int().nonnegative(), storageRef: z.string().max(300) })).max(500).default([]),
  storage: z.object({ label: z.string().max(60), capacityBytes: z.number().int().nonnegative(), usedBytes: z.number().int().nonnegative() }).optional(),
});

export async function ingestBridgeReport(db: Db, bridge: { bridgeId: string; ownerId: string }, input: unknown, push: PushProvider | null, rt?: RealtimePublisher) {
  const d = parse(bridgeReport, input);
  const camIds = [...new Set([...d.cameras.map((c) => c.cameraId), ...d.events.map((e) => e.cameraId), ...d.recordings.map((r) => r.cameraId)])];
  // A bridge may only report on cameras connected through IT.
  const owned = camIds.length
    ? await db.select({ cameraId: t.cameraConnections.cameraId, name: t.cameras.name, status: t.cameras.status, ownerId: t.cameras.ownerId })
        .from(t.cameraConnections).innerJoin(t.cameras, eq(t.cameras.id, t.cameraConnections.cameraId))
        .where(and(eq(t.cameraConnections.bridgeId, bridge.bridgeId), inArray(t.cameraConnections.cameraId, camIds)))
    : [];
  const allowed = new Map(owned.map((o) => [o.cameraId, o]));
  const rejected = camIds.filter((id) => !allowed.has(id));

  for (const c of d.cameras) {
    const cam = allowed.get(c.cameraId);
    if (!cam) continue;
    await db.update(t.cameras).set({ status: c.status, batteryPct: c.batteryPct ?? null, lastSeenAt: c.status === "online" ? new Date() : undefined }).where(eq(t.cameras.id, c.cameraId));
    if (c.lastError !== undefined) await db.update(t.cameraConnections).set({ lastError: c.lastError }).where(eq(t.cameraConnections.cameraId, c.cameraId));
    if (c.verifiedCapabilities) {
      await db.delete(t.cameraCapabilities).where(eq(t.cameraCapabilities.cameraId, c.cameraId));
      if (c.verifiedCapabilities.length) await db.insert(t.cameraCapabilities).values(c.verifiedCapabilities.map((capability) => ({ cameraId: c.cameraId, capability })));
    }
    if (cam.status === "online" && c.status === "offline") {
      await notify(db, { userIds: [cam.ownerId], type: "camera_offline", title: "Camera offline", body: `${cam.name} stopped responding.`, scopes: { camera: c.cameraId }, dedupeKey: `offline:${c.cameraId}` }, push, rt);
    }
  }
  for (const e of d.events) {
    const cam = allowed.get(e.cameraId);
    if (!cam) continue;
    const [ev] = await db.insert(t.cameraEvents).values({ cameraId: e.cameraId, kind: e.kind, zone: e.zone ?? null, snapshotRef: e.snapshotRef ?? null, occurredAt: new Date(e.occurredAt) }).returning({ id: t.cameraEvents.id });
    const [own] = await db.select({ paused: t.users.cameraSharingPausedAt }).from(t.users).where(eq(t.users.id, cam.ownerId));
    const viewers = own?.paused ? [] : (await db.select({ u: t.cameraAccessPermissions.userId, perms: t.cameraAccessPermissions.permissions, until: t.cameraAccessPermissions.validUntil }).from(t.cameraAccessPermissions)
      .where(and(eq(t.cameraAccessPermissions.cameraId, e.cameraId), isNull(t.cameraAccessPermissions.revokedAt))))
      .filter((v) => v.perms.includes("motion_alerts") && (!v.until || v.until > new Date()));
    const type = e.kind === "doorbell" ? "doorbell" : e.kind === "package" ? "package" : "camera_motion";
    const label = { motion: "Motion", person: "Person", vehicle: "Vehicle", animal: "Animal", package: "Package", doorbell: "Doorbell" }[e.kind];
    await notify(db, { userIds: [cam.ownerId, ...viewers.map((v) => v.u)], type, title: `${label} — ${cam.name}`, body: e.kind === "doorbell" ? "Someone is at the door." : `${label} detected.`, scopes: { camera: e.cameraId }, data: { cameraId: e.cameraId, eventId: ev!.id }, dedupeKey: `${e.kind}:${e.cameraId}:${e.occurredAt.slice(0, 16)}` }, push, rt);
  }
  if (d.recordings.length) {
    const rows = d.recordings.filter((r) => allowed.has(r.cameraId)).map((r) => ({ ...r, startedAt: new Date(r.startedAt), endedAt: new Date(r.endedAt) }));
    if (rows.length) await db.insert(t.recordings).values(rows);
  }
  if (d.storage) {
    const existing = await db.select().from(t.storageDevices).where(and(eq(t.storageDevices.bridgeId, bridge.bridgeId), eq(t.storageDevices.label, d.storage.label)));
    if (existing[0]) {
      await db.update(t.storageDevices).set({ capacityBytes: d.storage.capacityBytes, usedBytes: d.storage.usedBytes, updatedAt: new Date() }).where(eq(t.storageDevices.id, existing[0].id));
      const max = existing[0].maxBytes ?? d.storage.capacityBytes;
      if (max > 0 && d.storage.usedBytes / max >= 0.9) {
        await notify(db, { userIds: [bridge.ownerId], type: "storage_warning", title: "Recording storage almost full", body: `${d.storage.label} is ${Math.round((d.storage.usedBytes / max) * 100)}% full. Oldest clips will be removed automatically.`, dedupeKey: `storage:${existing[0].id}` }, push, rt);
      }
    } else {
      await db.insert(t.storageDevices).values({ bridgeId: bridge.bridgeId, kind: "local_disk", label: d.storage.label, capacityBytes: d.storage.capacityBytes, usedBytes: d.storage.usedBytes });
    }
  }
  return { accepted: camIds.length - rejected.length, rejectedCameraIds: rejected };
}

/** Bridge pulls its configuration (camera hosts + decrypted creds). Only ever sent to the authenticated bridge. */
export async function bridgeConfig(db: Db, cfg: Config, bridge: { bridgeId: string }, decrypt: (s: string) => string) {
  const rows = await db.select({ cameraId: t.cameraConnections.cameraId, method: t.cameraConnections.method, host: t.cameraConnections.host, port: t.cameraConnections.port, path: t.cameraConnections.path, secretsEnc: t.cameraConnections.secretsEnc })
    .from(t.cameraConnections).where(eq(t.cameraConnections.bridgeId, bridge.bridgeId));
  const storage = await db.select().from(t.storageDevices).where(eq(t.storageDevices.bridgeId, bridge.bridgeId));
  return {
    cameras: rows.map((r) => ({ ...r, secretsEnc: undefined, credentials: r.secretsEnc ? (JSON.parse(decrypt(r.secretsEnc)) as { username: string; password: string }) : null })),
    retention: storage.map((s) => ({ label: s.label, retentionDays: s.retentionDays, maxBytes: s.maxBytes })),
  };
}

export { planRetention, BRANDS };
