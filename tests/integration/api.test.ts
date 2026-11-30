/**
 * Integration tests against a real PostgreSQL + PostGIS database.
 * Run: TEST_DATABASE_URL=postgres://... pnpm test
 * Skipped automatically when TEST_DATABASE_URL is not set.
 * WARNING: drops and recreates the `public` schema of that database.
 */
import { randomBytes } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb, tables as t, type Db } from "@around-you/database";
import { totp } from "@around-you/authentication";
import { decryptField } from "@around-you/authentication";
import { account, admin, auth, cameras, circles, households, locations, notifications, roads, safety, type AuthContext, type Config, type Mailer } from "@around-you/api-core";
import { eq } from "drizzle-orm";

const URL_ = process.env.TEST_DATABASE_URL;
const run = URL_ ? describe : describe.skip;

const cfg: Config = {
  jwtSecret: "integration-secret-integration-secret-xx",
  encryptionKeys: { k1: randomBytes(32).toString("base64") },
  activeKeyId: "k1",
  appUrl: "http://localhost:3000",
  routingUrl: undefined,
  ipSalt: "salt",
};
const sent: Array<{ to: string; subject: string; text: string }> = [];
const mailer: Mailer = { async send(to, subject, text) { sent.push({ to, subject, text }); } };
const tokenFrom = (text: string) => text.match(/token=([\w-]+)/)![1]!;

let db: Db;
let pool: pg.Pool;

async function resetDb() {
  pool = new pg.Pool({ connectionString: URL_ });
  await pool.query("DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;");
  const dir = join(__dirname, "../../packages/database/migrations");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    for (const stmt of readFileSync(join(dir, f), "utf8").split("--> statement-breakpoint")) if (stmt.trim()) await pool.query(stmt);
  }
}

async function signUp(email: string, name: string) {
  await auth.register(db, cfg, mailer, { email, password: "Sup3rSecret!!", displayName: name, acceptedTermsVersion: "2026-11", ageAttestation: "13_or_older" }, { ipHash: null });
  const l = await auth.login(db, cfg, { email, password: "Sup3rSecret!!", platform: "ios", deviceName: `${name}'s phone` }, { ipHash: null, ua: "test" });
  const ctx = await auth.authenticate(db, cfg, `Bearer ${l.accessToken}`);
  return { ctx, login: l };
}

const sample = (lat: number, lng: number, iso: string, extra: Record<string, unknown> = {}) => ({
  lat, lng, accuracy: 10, speed: null, heading: null, altitude: null, recordedAt: iso, battery: 0.8, isCharging: false, motion: "unknown", ...extra,
});

run("integration (Postgres + PostGIS)", () => {
  let mom: { ctx: AuthContext; login: Awaited<ReturnType<typeof auth.login>> };
  let teen: typeof mom;
  let stranger: typeof mom;
  let circleId: string;

  beforeAll(async () => {
    await resetDb();
    db = getDb(URL_, "pg");
    mom = await signUp("mom@example.com", "Mom");
    teen = await signUp("teen@example.com", "Teen");
    stranger = await signUp("stranger@example.com", "Stranger");
  }, 60_000);
  afterAll(async () => { await pool?.end(); });

  describe("registration & authentication", () => {
    it("sends verification email and verifies", async () => {
      const mail = sent.find((m) => m.to === "mom@example.com" && m.subject.includes("Verify"))!;
      expect(await auth.verifyEmail(db, tokenFrom(mail.text))).toEqual({ verified: true });
      await expect(auth.verifyEmail(db, tokenFrom(mail.text))).rejects.toThrow(/invalid or has expired/);
    });
    it("duplicate registration does not reveal account existence", async () => {
      const r = await auth.register(db, cfg, mailer, { email: "MOM@example.com", password: "Sup3rSecret!!", displayName: "X", acceptedTermsVersion: "1", ageAttestation: "13_or_older" }, { ipHash: null });
      expect(r).toEqual({ userId: null, verificationSent: true });
    });
    it("rejects under-13 self sign-up", async () => {
      await expect(auth.register(db, cfg, mailer, { email: "kid@example.com", password: "Sup3rSecret!!", displayName: "Kid", acceptedTermsVersion: "1", ageAttestation: "guardian_managed" }, { ipHash: null })).rejects.toMatchObject({ code: "guardian_required" });
    });
    it("wrong password and unknown email give the same error", async () => {
      await expect(auth.login(db, cfg, { email: "mom@example.com", password: "nope" }, { ipHash: null, ua: null })).rejects.toMatchObject({ code: "invalid_credentials" });
      await expect(auth.login(db, cfg, { email: "ghost@example.com", password: "nope" }, { ipHash: null, ua: null })).rejects.toMatchObject({ code: "invalid_credentials" });
    });
    it("rotates refresh tokens and detects reuse", async () => {
      const s = await signUp("rotate@example.com", "Rot");
      const r1 = await auth.refresh(db, cfg, s.login.refreshToken);
      await expect(auth.refresh(db, cfg, s.login.refreshToken)).rejects.toMatchObject({ status: 401 });
      await expect(auth.refresh(db, cfg, r1.refreshToken)).rejects.toMatchObject({ status: 401 }); // family revoked
    });
    it("session revocation is immediate", async () => {
      const s = await signUp("revoke@example.com", "Rev");
      await auth.logout(db, s.ctx);
      await expect(auth.authenticate(db, cfg, `Bearer ${s.login.accessToken}`)).rejects.toMatchObject({ status: 401 });
    });
    it("enables MFA and requires the code at login", async () => {
      const s = await signUp("mfa@example.com", "Mfa");
      const setup = await auth.beginMfaSetup(db, cfg, s.ctx);
      await auth.confirmMfaSetup(db, cfg, s.ctx, totp(setup.secret));
      const [u] = await db.select({ enc: t.users.mfaTotpSecretEnc }).from(t.users).where(eq(t.users.email, "mfa@example.com"));
      expect(u!.enc).not.toContain(setup.secret);
      expect(decryptField(u!.enc!, cfg.encryptionKeys)).toBe(setup.secret);
      await expect(auth.login(db, cfg, { email: "mfa@example.com", password: "Sup3rSecret!!" }, { ipHash: null, ua: null })).rejects.toMatchObject({ code: "mfa_required" });
    });
    it("password reset revokes all sessions", async () => {
      const s = await signUp("reset@example.com", "Reset");
      await auth.forgotPassword(db, cfg, mailer, "reset@example.com");
      const mail = sent.findLast((m) => m.to === "reset@example.com" && m.subject.includes("Reset"))!;
      await auth.resetPassword(db, { token: tokenFrom(mail.text), password: "Brand-new-pass-1" });
      await expect(auth.authenticate(db, cfg, `Bearer ${s.login.accessToken}`)).rejects.toMatchObject({ status: 401 });
    });
  });

  describe("circles, invitations & sharing permissions", () => {
    it("creates circle and invites", async () => {
      const c = await circles.createCircle(db, mom.ctx, { name: "Evans Family", kind: "family" });
      circleId = c.id;
      const inv = await circles.createInvite(db, mom.ctx, circleId, {});
      await expect(circles.acceptInvite(db, teen.ctx, "WRONGCODE")).rejects.toMatchObject({ code: "invalid_invite" });
      expect(await circles.acceptInvite(db, teen.ctx, inv.code.toLowerCase())).toMatchObject({ circleId, sharingPaused: true });
      await expect(circles.acceptInvite(db, stranger.ctx, inv.code)).rejects.toMatchObject({ code: "invalid_invite" }); // single use
    });
    it("members cannot invite; strangers cannot see the circle", async () => {
      await expect(circles.createInvite(db, teen.ctx, circleId, {})).rejects.toMatchObject({ status: 403 });
      await expect(circles.circleMembers(db, stranger.ctx, circleId)).rejects.toMatchObject({ status: 404 });
    });
    it("sharing is paused by default — nothing visible", async () => {
      await locations.ingestLocations(db, teen.ctx, { deviceId: teen.login.deviceId, samples: [sample(33.1507, -96.8236, new Date().toISOString())] });
      const m = (await circles.circleMembers(db, mom.ctx, circleId)).find((x) => x.userId === teen.ctx.userId)!;
      expect(m.location).toBeNull();
      expect(m).toMatchObject({ sharing: "hidden", hiddenReason: "sharing_paused" });
    });
    it("precise sharing reveals position; approximate coarsens it", async () => {
      await circles.setMySharing(db, teen.ctx, { circleId, precision: "precise", shareSpeed: true, shareBattery: true, expiresAt: null });
      let m = (await circles.circleMembers(db, mom.ctx, circleId)).find((x) => x.userId === teen.ctx.userId)!;
      expect(m.location).toMatchObject({ lat: 33.1507, lng: -96.8236 });
      expect(m.freshness).toBe("live");
      await circles.setMySharing(db, teen.ctx, { circleId, precision: "approximate", shareSpeed: false, shareBattery: false, expiresAt: null });
      m = (await circles.circleMembers(db, mom.ctx, circleId)).find((x) => x.userId === teen.ctx.userId)!;
      expect(m.location).toMatchObject({ lat: 33.15, lng: -96.82, speedMps: null, battery: null, address: null });
    });
    it("expired temporary sharing hides location", async () => {
      await circles.setMySharing(db, teen.ctx, { circleId, precision: "precise", shareSpeed: true, shareBattery: true, expiresAt: new Date(Date.now() - 1000).toISOString() });
      const m = (await circles.circleMembers(db, mom.ctx, circleId)).find((x) => x.userId === teen.ctx.userId)!;
      expect(m).toMatchObject({ hiddenReason: "sharing_expired", location: null });
      await circles.setMySharing(db, teen.ctx, { circleId, precision: "precise", shareSpeed: true, shareBattery: true, expiresAt: null });
    });
    it("history requires the subject's separate consent", async () => {
      await expect(circles.memberHistory(db, mom.ctx, circleId, teen.ctx.userId)).rejects.toMatchObject({ status: 403 });
      await circles.setHistoryConsent(db, teen.ctx, circleId, true);
      expect(Array.isArray(await circles.memberHistory(db, mom.ctx, circleId, teen.ctx.userId))).toBe(true);
    });
  });

  describe("location processing & geofences", () => {
    it("rejects devices you don't own", async () => {
      await expect(locations.ingestLocations(db, stranger.ctx, { deviceId: teen.login.deviceId, samples: [sample(1, 1, new Date().toISOString())] })).rejects.toMatchObject({ status: 403 });
    });
    it("filters bad fixes, computes speed, thins history, opens a trip", async () => {
      const t0 = Date.now() + 60_000;
      const iso = (s: number) => new Date(t0 + s * 1000).toISOString();
      const r = await locations.ingestLocations(db, teen.ctx, { deviceId: teen.login.deviceId, samples: [
        sample(33.1507, -96.8236, iso(0)),
        sample(33.1527, -96.8236, iso(10)), // ~222 m / 10 s ≈ 22 m/s
        sample(33.1547, -96.8236, iso(20)),
        sample(34.5, -96.8, iso(25)), // teleport
        sample(33.1548, -96.8236, iso(26), { accuracy: 900 }), // low accuracy
      ] });
      expect(r.accepted).toBe(3);
      expect(r.rejected).toMatchObject({ teleport: 1, low_accuracy: 1 });
      expect(r.tripId).toBeTruthy();
      const m = (await circles.circleMembers(db, mom.ctx, circleId)).find((x) => x.userId === teen.ctx.userId)!;
      expect(m.location!.motion).toBe("driving");
      expect(m.location!.speedMps!).toBeGreaterThan(18);
    });
    it("emits arrive/leave notifications to circle members", async () => {
      await locations.createGeofence(db, mom.ctx, { circleId, name: "School", center: { lat: 33.2, lng: -96.8 }, radiusMeters: 200, notifyOnArrive: true, notifyOnLeave: true });
      const base = Date.now() + 10 * 60_000;
      const iso = (s: number) => new Date(base + s * 1000).toISOString();
      await locations.ingestLocations(db, teen.ctx, { deviceId: teen.login.deviceId, samples: [sample(33.19, -96.8, iso(0))] }); // outside (~1.1 km)
      await locations.ingestLocations(db, teen.ctx, { deviceId: teen.login.deviceId, samples: [sample(33.2, -96.8, iso(120))] }); // inside
      const n = await notifications.listNotifications(db, mom.ctx);
      expect(n.some((x) => x.type === "arrival" && x.title === "Arrived at School")).toBe(true);
      expect((await notifications.listNotifications(db, teen.ctx)).some((x) => x.type === "arrival")).toBe(false);
    });
    it("muting arrivals for a person suppresses them", async () => {
      await notifications.setPreference(db, mom.ctx, { type: "departure", scopeKind: "person", scopeId: teen.ctx.userId, push: false, inApp: false, vibrate: false });
      await locations.ingestLocations(db, teen.ctx, { deviceId: teen.login.deviceId, samples: [sample(33.19, -96.8, new Date(Date.now() + 20 * 60_000).toISOString())] });
      expect((await notifications.listNotifications(db, mom.ctx)).some((x) => x.type === "departure")).toBe(false);
    });
  });

  describe("road reporting", () => {
    it("creates, dedupes, lists with disclaimer, and blocks notes while driving", async () => {
      // age the accounts so they're not routed to moderation
      await db.update(t.users).set({ createdAt: new Date(Date.now() - 30 * 86_400_000) });
      const a = await roads.createRoadReport(db, mom.ctx, { type: "police", location: { lat: 33.1, lng: -96.8 } });
      const b = await roads.createRoadReport(db, teen.ctx, { type: "police", location: { lat: 33.1005, lng: -96.8 } });
      expect(b).toMatchObject({ id: a.id, merged: true });
      const near = await roads.nearbyReports(db, { lat: 33.1, lng: -96.8 });
      expect(near).toHaveLength(1);
      expect(near[0]!.disclaimer).toMatch(/Community-reported/);
      expect(near[0]!.confirmations).toBe(1);
      await expect(roads.createRoadReport(db, mom.ctx, { type: "hazard", location: { lat: 33.1, lng: -96.8 }, note: "tire", reporterSpeedMps: 25 })).rejects.toMatchObject({ code: "driving" });
    });
  });

  describe("cameras, home bridge & recordings", () => {
    let bridgeId: string;
    let bridgeSecret: string;
    let cameraId: string;
    let propertyId: string;
    it("pairs a bridge once with a pairing code", async () => {
      propertyId = (await cameras.createProperty(db, mom.ctx, { name: "Home" })).id;
      const p = await cameras.startBridgePairing(db, mom.ctx, { name: "Office PC", propertyId });
      await expect(cameras.authenticateBridge(db, p.bridgeId, "Bridge anything")).rejects.toMatchObject({ status: 401 });
      const done = await cameras.completeBridgePairing(db, { pairingCode: p.pairingCode, version: "0.1.0" });
      bridgeId = done.bridgeId;
      bridgeSecret = done.bridgeSecret;
      await expect(cameras.completeBridgePairing(db, { pairingCode: p.pairingCode, version: "0.1.0" })).rejects.toMatchObject({ code: "invalid_pairing" });
      expect(await cameras.authenticateBridge(db, bridgeId, `Bridge ${bridgeSecret}`)).toMatchObject({ bridgeId });
      await expect(cameras.authenticateBridge(db, bridgeId, `Bridge ${bridgeSecret}x`)).rejects.toMatchObject({ status: 401 });
    });
    it("refuses public camera hosts and other users' bridges", async () => {
      await expect(cameras.addManualCamera(db, cfg, mom.ctx, { propertyId, name: "Cam", method: "rtsp", host: "8.8.8.8", homeBridgeId: bridgeId })).rejects.toMatchObject({ code: "public_host" });
      const sp = (await cameras.createProperty(db, stranger.ctx, { name: "Theirs" })).id;
      await expect(cameras.addManualCamera(db, cfg, stranger.ctx, { propertyId: sp, name: "Cam", method: "rtsp", host: "192.168.1.5", homeBridgeId: bridgeId })).rejects.toMatchObject({ status: 404 });
    });
    it("adds a camera with encrypted credentials; only bridge gets them back", async () => {
      cameraId = (await cameras.addManualCamera(db, cfg, mom.ctx, { propertyId, name: "Front Door", method: "rtsp", host: "192.168.1.40", path: "/stream1", username: "cam", password: "hunter2", homeBridgeId: bridgeId })).cameraId;
      const [conn] = await db.select().from(t.cameraConnections).where(eq(t.cameraConnections.cameraId, cameraId));
      expect(conn!.secretsEnc).not.toContain("hunter2");
      const conf = await cameras.bridgeConfig(db, cfg, { bridgeId }, (s) => decryptField(s, cfg.encryptionKeys));
      expect(conf.cameras[0]!.credentials).toEqual({ username: "cam", password: "hunter2" });
      const list = await cameras.listCameras(db, mom.ctx);
      expect(JSON.stringify(list)).not.toContain("hunter2");
    });
    it("bridge reports capabilities, events, recordings; cannot touch other cameras", async () => {
      const r = await cameras.ingestBridgeReport(db, { bridgeId, ownerId: mom.ctx.userId }, {
        cameras: [{ cameraId, status: "online", verifiedCapabilities: ["live_view", "snapshot", "motion_events"] }, { cameraId: "00000000-0000-4000-8000-000000000000", status: "online" }],
        events: [{ cameraId, kind: "person", occurredAt: new Date().toISOString() }],
        recordings: [{ cameraId, kind: "event", startedAt: new Date(Date.now() - 30_000).toISOString(), endedAt: new Date().toISOString(), bytes: 1_200_000, storageRef: "front/2026-11-30/clip1.mp4" }],
      }, null);
      expect(r.rejectedCameraIds).toEqual(["00000000-0000-4000-8000-000000000000"]);
      const [cam] = await cameras.listCameras(db, mom.ctx);
      expect(cam!.capabilities.sort()).toEqual(["live_view", "motion_events", "snapshot"]);
      expect(cam!.capabilities).not.toContain("two_way_audio");
      expect(await cameras.cameraRecordings(db, mom.ctx, cameraId)).toHaveLength(1);
      expect((await notifications.listNotifications(db, mom.ctx)).some((n) => n.title.startsWith("Person"))).toBe(true);
    });
    it("enforces camera access authorization", async () => {
      await expect(cameras.cameraRecordings(db, stranger.ctx, cameraId)).rejects.toMatchObject({ status: 404 });
      await expect(cameras.createLiveTicket(db, cfg, stranger.ctx, cameraId, "g".repeat(40))).rejects.toMatchObject({ status: 404 });
      await cameras.shareCamera(db, mom.ctx, cameraId, { email: "teen@example.com", role: "viewer" });
      expect(await cameras.cameraRecordings(db, teen.ctx, cameraId)).toHaveLength(1);
      await expect(cameras.updateCamera(db, teen.ctx, cameraId, { name: "Mine" })).rejects.toMatchObject({ status: 403 });
      const ticket = await cameras.createLiveTicket(db, cfg, teen.ctx, cameraId, "g".repeat(40));
      expect(await cameras.verifyLiveTicket(ticket.ticket, "g".repeat(40))).toMatchObject({ cameraId, bridgeId, userId: teen.ctx.userId });
      await cameras.updateCamera(db, mom.ctx, cameraId, { privacyMode: true });
      await expect(cameras.createLiveTicket(db, cfg, teen.ctx, cameraId, "g".repeat(40))).rejects.toMatchObject({ status: 403 });
      await cameras.updateCamera(db, mom.ctx, cameraId, { privacyMode: false });
      await cameras.revokeCameraShare(db, mom.ctx, cameraId, teen.ctx.userId);
      await expect(cameras.cameraRecordings(db, teen.ctx, cameraId)).rejects.toMatchObject({ status: 404 });
    });
    it("revoked bridge can no longer authenticate", async () => {
      await cameras.revokeBridge(db, mom.ctx, bridgeId);
      await expect(cameras.authenticateBridge(db, bridgeId, `Bridge ${bridgeSecret}`)).rejects.toMatchObject({ status: 401 });
    });
  });

  describe("emergency alerts", () => {
    it("SOS notifies circle members and emails unlinked contacts", async () => {
      await safety.addContact(db, teen.ctx, { name: "Aunt", phone: "+1 214 555 0100", email: "aunt@example.com" });
      const r = await safety.activateSos(db, teen.ctx, { trigger: "manual_button", location: { lat: 33.15, lng: -96.82 }, accuracy: 10 }, { push: null, mailer, appUrl: cfg.appUrl });
      expect(r.notifiedMembers).toBe(1);
      expect(r.emailedContacts).toBe(1);
      expect(r.emergencyNumber).toBe("911");
      const n = await notifications.listNotifications(db, mom.ctx);
      expect(n.find((x) => x.type === "sos")).toMatchObject({ priority: "critical" });
      expect(sent.some((m) => m.to === "aunt@example.com" && m.text.includes("openstreetmap"))).toBe(true);
    });
    it("SOS cannot be muted", async () => {
      expect(await notifications.setPreference(db, mom.ctx, { type: "sos", push: false, inApp: false, vibrate: false })).toMatchObject({ saved: false });
    });
    it("missed check-ins escalate", async () => {
      const c = await safety.scheduleCheckIn(db, teen.ctx, { dueAt: new Date(Date.now() + 60_000).toISOString(), graceMinutes: 1 });
      expect(await safety.escalateMissedCheckIns(db, null, new Date(Date.now() + 5 * 60_000))).toEqual({ escalated: 1 });
      expect(c.id).toBeTruthy();
    });
  });

  describe("cross-account data isolation", () => {
    it("users cannot reach each other's private data", async () => {
      const place = await locations.savePlace(db, mom.ctx, { label: "Home", kind: "home", lat: 33.15, lng: -96.82 });
      expect(await locations.listPlaces(db, stranger.ctx)).toEqual([]);
      await expect(locations.deletePlace(db, stranger.ctx, place.id)).rejects.toMatchObject({ status: 404 });
      expect(await cameras.listCameras(db, stranger.ctx)).toEqual([]);
      expect((await auth.listSessions(db, stranger.ctx)).every((s) => s.id !== mom.ctx.sessionId)).toBe(true);
      await expect(auth.revokeSession(db, stranger.ctx, mom.ctx.sessionId)).rejects.toMatchObject({ status: 404 });
      await expect(circles.memberHistory(db, stranger.ctx, circleId, teen.ctx.userId)).rejects.toMatchObject({ status: 404 });
      await expect(circles.setMySharing(db, stranger.ctx, { circleId, precision: "precise", shareSpeed: true, shareBattery: true, expiresAt: null })).rejects.toMatchObject({ status: 404 });
      expect(await safety.listContacts(db, stranger.ctx)).toEqual([]);
      expect(await notifications.listNotifications(db, stranger.ctx)).toEqual([]);
    });
    it("non-admins and admins without MFA can't use admin endpoints", async () => {
      await expect(admin.overview(db, mom.ctx)).rejects.toMatchObject({ status: 403 });
      await expect(admin.overview(db, { ...mom.ctx, roles: ["admin:ops"], mfa: false })).rejects.toMatchObject({ status: 403 });
      const o = await admin.overview(db, { ...mom.ctx, roles: ["admin:ops"], mfa: true });
      expect(o.users.total).toBeGreaterThan(2);
      expect(JSON.stringify(o)).not.toMatch(/33\.15/); // no locations in admin views
    });
  });

  describe("data export & account deletion", () => {
    it("exports user data", async () => {
      const e = await account.exportData(db, teen.ctx);
      expect(e.format).toBe("around-you-export-v1");
      expect(e.locationHistory.length).toBeGreaterThan(0);
    });
    it("requires password, pauses sharing immediately, then hard-deletes", async () => {
      await expect(account.requestDeletion(db, teen.ctx, { password: "wrong" })).rejects.toMatchObject({ status: 401 });
      const r = await account.requestDeletion(db, teen.ctx, { password: "Sup3rSecret!!" });
      expect(r.graceDays).toBe(14);
      const m = (await circles.circleMembers(db, mom.ctx, circleId)).find((x) => x.userId === teen.ctx.userId)!;
      expect(m.location).toBeNull();
      await expect(auth.authenticate(db, cfg, `Bearer ${teen.login.accessToken}`)).rejects.toMatchObject({ status: 401 });
      expect(await account.executeDueDeletions(db, new Date(Date.now() + 15 * 86_400_000))).toEqual({ deleted: 1 });
      expect(await db.select().from(t.users).where(eq(t.users.id, teen.ctx.userId))).toEqual([]);
      expect(await db.select().from(t.locationHistory).where(eq(t.locationHistory.userId, teen.ctx.userId))).toEqual([]);
      expect((await circles.circleMembers(db, mom.ctx, circleId)).some((x) => x.userId === teen.ctx.userId)).toBe(false);
    });
  });
});

/* ---------------- Connected households & per-camera sharing ---------------- */
run("integration: connected households", () => {
  let me: Awaited<ReturnType<typeof signUpH>>; let sis: typeof me; let bro: typeof me; let stranger: typeof me;
  let cameraId: string; let connId: string;
  async function signUpH(email: string, name: string) {
    await auth.register(db, cfg, mailer, { email, password: "Sup3rSecret!!", displayName: name, acceptedTermsVersion: "1", ageAttestation: "13_or_older" }, { ipHash: null });
    const l = await auth.login(db, cfg, { email, password: "Sup3rSecret!!", platform: "ios" }, { ipHash: null, ua: null });
    return { ctx: await auth.authenticate(db, cfg, `Bearer ${l.accessToken}`), login: l };
  }
  beforeAll(async () => {
    me = await signUpH("h-me@example.com", "Avery"); sis = await signUpH("h-sis@example.com", "Sasha Evans");
    bro = await signUpH("h-bro@example.com", "Ben"); stranger = await signUpH("h-x@example.com", "X");
    const prop = await cameras.createProperty(db, me.ctx, { name: "Home" });
    const b = await cameras.startBridgePairing(db, me.ctx, { propertyId: prop.id });
    await cameras.completeBridgePairing(db, { pairingCode: b.pairingCode, version: "t" });
    cameraId = (await cameras.addManualCamera(db, cfg, me.ctx, { propertyId: prop.id, name: "Front Door", method: "rtsp", host: "192.168.1.40", homeBridgeId: b.bridgeId })).cameraId;
  }, 60_000);

  it("invites by email and connects only the invited account", async () => {
    const inv = await households.createConnection(db, me.ctx, mailer, cfg.appUrl, { name: "Sister's Home", city: "Houston, TX", contact: "h-sis@example.com" });
    expect(inv.emailed).toBe(true);
    expect(sent.at(-1)!.text).toContain(inv.code);
    await expect(households.acceptConnection(db, stranger.ctx, { code: inv.code })).rejects.toMatchObject({ code: "invalid_invite" });
    expect(await households.acceptConnection(db, sis.ctx, { code: inv.code })).toMatchObject({ connected: true });
    connId = inv.id;
    const p = await households.privacyOverview(db, me.ctx);
    expect(p.households[0]).toMatchObject({ name: "Sister's Home", city: "Houston, TX", status: "active", sharing: "nothing_shared" });
  });
  it("phone invites return a code to share (no SMS)", async () => {
    const inv = await households.createConnection(db, me.ctx, mailer, cfg.appUrl, { name: "Brother's Home", city: "Atlanta, GA", contact: "+1 404 555 0100" });
    expect(inv.emailed).toBe(false);
    await households.acceptConnection(db, bro.ctx, { code: inv.code });
  });
  it("connecting shares nothing until a camera is shared", async () => {
    await expect(cameras.cameraRecordings(db, sis.ctx, cameraId)).rejects.toMatchObject({ status: 404 });
  });
  it("selected members get only the chosen permissions", async () => {
    const before = await households.getCameraSharing(db, me.ctx, cameraId);
    expect(before.people.map((p) => p.relation)).toEqual(["household", "household"]);
    await expect(households.setCameraSharing(db, me.ctx, cameraId, { mode: "selected", userIds: [stranger.ctx.userId], permissions: ["live_view"], duration: "forever" })).rejects.toMatchObject({ status: 403 });
    await households.setCameraSharing(db, me.ctx, cameraId, { mode: "selected", userIds: [sis.ctx.userId], permissions: ["live_view", "motion_alerts"], duration: "forever" });
    expect((await cameras.createLiveTicket(db, cfg, sis.ctx, cameraId, "g".repeat(40))).ticket).toBeTruthy();
    await expect(cameras.cameraRecordings(db, sis.ctx, cameraId)).rejects.toMatchObject({ status: 403 });
    await expect(cameras.cameraRecordings(db, bro.ctx, cameraId)).rejects.toMatchObject({ status: 404 });
    const homes = await households.connectedHomes(db, sis.ctx);
    expect(homes.homes[1]).toMatchObject({ kind: "shared", name: "Avery's Home", sharedCameraCount: 1 });
    expect((await households.privacyOverview(db, me.ctx)).activelySharedWith).toBe(1);
    expect(await households.setCameraSharing(db, me.ctx, cameraId, { mode: "selected", userIds: [sis.ctx.userId], permissions: ["live_view", "recordings"], duration: "24h" })).toMatchObject({ sharedWith: 1 });
    expect(await cameras.cameraRecordings(db, sis.ctx, cameraId)).toEqual([]);
  });
  it("pause all blocks every household but not the owner", async () => {
    await households.setSharingPaused(db, me.ctx, { paused: true });
    await expect(cameras.createLiveTicket(db, cfg, sis.ctx, cameraId, "g".repeat(40))).rejects.toMatchObject({ status: 403 });
    expect((await households.connectedHomes(db, sis.ctx)).homes[1]).toMatchObject({ sharingPaused: true, cameras: [] });
    expect((await cameras.createLiveTicket(db, cfg, me.ctx, cameraId, "g".repeat(40))).ticket).toBeTruthy();
    await households.setSharingPaused(db, me.ctx, { paused: false });
    expect((await cameras.createLiveTicket(db, cfg, sis.ctx, cameraId, "g".repeat(40))).ticket).toBeTruthy();
  });
  it("only me revokes everyone", async () => {
    await households.setCameraSharing(db, me.ctx, cameraId, { mode: "only_me", userIds: [], permissions: ["live_view"], duration: "forever" });
    await expect(cameras.cameraRecordings(db, sis.ctx, cameraId)).rejects.toMatchObject({ status: 404 });
  });
  it("revoking a household removes its access immediately", async () => {
    await households.setCameraSharing(db, me.ctx, cameraId, { mode: "selected", userIds: [sis.ctx.userId], permissions: ["live_view"], duration: "forever" });
    await households.revokeConnection(db, me.ctx, connId);
    await expect(cameras.createLiveTicket(db, cfg, sis.ctx, cameraId, "g".repeat(40))).rejects.toMatchObject({ status: 404 });
    expect((await households.privacyOverview(db, me.ctx)).households.map((h) => h.name)).toEqual(["Brother's Home"]);
    await expect(households.revokeConnection(db, stranger.ctx, connId)).rejects.toMatchObject({ status: 404 });
    await expect(households.getCameraSharing(db, sis.ctx, cameraId)).rejects.toMatchObject({ status: 404 });
  });
});
