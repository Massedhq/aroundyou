import { AppError, account, admin, auth, automation, cameras, circles, households, locations, notifications, roads, safety } from "@around-you/api-core";
import { checkDatabase } from "@around-you/database";
import { decryptField } from "@around-you/authentication";
import type { RouteDef } from "./http";

const gatewaySecret = () => process.env.CAMERA_GATEWAY_SECRET ?? "";
const db = (c: { deps: { db: () => import("@around-you/database").Db } }) => c.deps.db();

/**
 * Complete API route table. Every handler is a thin adapter over
 * @around-you/api-core, where authorization is enforced.
 */
export const routes: RouteDef[] = [
  /* ---------- health ---------- */
  { method: "GET", path: "/health", handler: async () => ({ status: "ok", time: new Date().toISOString(), version: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? "dev" }) },
  { method: "GET", path: "/health/db", rateLimit: 10, handler: async () => checkDatabase() },

  /* ---------- auth ---------- */
  { method: "POST", path: "/auth/register", rateLimit: 5, handler: async (c) => auth.register(db(c), c.deps.cfg, c.deps.mailer, await c.body(), { ipHash: c.ipHash }) },
  { method: "POST", path: "/auth/login", rateLimit: 10, handler: async (c) => auth.login(db(c), c.deps.cfg, await c.body(), { ipHash: c.ipHash, ua: c.req.headers.get("user-agent") }) },
  { method: "POST", path: "/auth/refresh", rateLimit: 30, handler: async (c) => auth.refresh(db(c), c.deps.cfg, ((await c.body()) as { refreshToken?: unknown }).refreshToken) },
  { method: "POST", path: "/auth/logout", handler: async (c) => auth.logout(db(c), await c.user()) },
  { method: "POST", path: "/auth/verify-email", rateLimit: 10, handler: async (c) => auth.verifyEmail(db(c), String(((await c.body()) as { token?: unknown }).token ?? "")) },
  { method: "POST", path: "/auth/resend-verification", rateLimit: 3, handler: async (c) => {
    const u = await c.user();
    const me = await account.me(db(c), u);
    if (me.emailVerifiedAt) return { alreadyVerified: true };
    await auth.sendEmailVerification(db(c), c.deps.cfg, c.deps.mailer, u.userId, me.email);
    return { sent: true };
  } },
  { method: "POST", path: "/auth/forgot-password", rateLimit: 5, handler: async (c) => auth.forgotPassword(db(c), c.deps.cfg, c.deps.mailer, ((await c.body()) as { email?: unknown }).email) },
  { method: "POST", path: "/auth/reset-password", rateLimit: 5, handler: async (c) => auth.resetPassword(db(c), await c.body()) },
  { method: "POST", path: "/auth/mfa/setup", rateLimit: 5, handler: async (c) => auth.beginMfaSetup(db(c), c.deps.cfg, await c.user()) },
  { method: "POST", path: "/auth/mfa/confirm", rateLimit: 10, handler: async (c) => auth.confirmMfaSetup(db(c), c.deps.cfg, await c.user(), ((await c.body()) as { code?: unknown }).code) },
  { method: "GET", path: "/auth/sessions", handler: async (c) => auth.listSessions(db(c), await c.user()) },
  { method: "DELETE", path: "/auth/sessions/:id", handler: async (c) => auth.revokeSession(db(c), await c.user(), c.params.id!) },

  /* ---------- account ---------- */
  { method: "GET", path: "/me", handler: async (c) => account.me(db(c), await c.user()) },
  { method: "PATCH", path: "/me", handler: async (c) => account.updateProfile(db(c), await c.user(), await c.body()) },
  { method: "GET", path: "/me/export", rateLimit: 3, handler: async (c) => account.exportData(db(c), await c.user()) },
  { method: "POST", path: "/me/delete", rateLimit: 3, handler: async (c) => account.requestDeletion(db(c), await c.user(), await c.body()) },
  { method: "POST", path: "/me/delete/cancel", handler: async (c) => account.cancelDeletion(db(c), await c.user()) },
  { method: "GET", path: "/devices", handler: async (c) => account.listDevices(db(c), await c.user()) },
  { method: "POST", path: "/devices/push-token", handler: async (c) => auth.registerPushToken(db(c), await c.user(), await c.body()) },
  { method: "DELETE", path: "/devices/:id", handler: async (c) => account.revokeDevice(db(c), await c.user(), c.params.id!) },

  /* ---------- circles ---------- */
  { method: "GET", path: "/circles", handler: async (c) => circles.listCircles(db(c), await c.user()) },
  { method: "POST", path: "/circles", rateLimit: 20, handler: async (c) => circles.createCircle(db(c), await c.user(), await c.body()) },
  { method: "GET", path: "/circles/:id/members", rateLimit: 240, handler: async (c) => circles.circleMembers(db(c), await c.user(), c.params.id!) },
  { method: "POST", path: "/circles/:id/invites", rateLimit: 20, handler: async (c) => circles.createInvite(db(c), await c.user(), c.params.id!, await c.body()) },
  { method: "POST", path: "/invites/accept", rateLimit: 10, handler: async (c) => circles.acceptInvite(db(c), await c.user(), ((await c.body()) as { code?: unknown }).code) },
  { method: "DELETE", path: "/circles/:id/members/:userId", handler: async (c) => circles.removeMember(db(c), await c.user(), c.params.id!, c.params.userId!) },
  { method: "PUT", path: "/sharing", handler: async (c) => circles.setMySharing(db(c), await c.user(), await c.body()) },
  { method: "PUT", path: "/circles/:id/history-consent", handler: async (c) => circles.setHistoryConsent(db(c), await c.user(), c.params.id!, ((await c.body()) as { consent?: unknown }).consent) },
  { method: "GET", path: "/circles/:id/members/:userId/history", handler: async (c) => circles.memberHistory(db(c), await c.user(), c.params.id!, c.params.userId!, Number(c.query.get("hours") ?? 24)) },
  { method: "POST", path: "/blocks/:userId", handler: async (c) => circles.blockUser(db(c), await c.user(), c.params.userId!) },

  /* ---------- locations ---------- */
  { method: "POST", path: "/locations", rateLimit: 240, handler: async (c) => locations.ingestLocations(db(c), await c.user(), await c.body(), { push: c.deps.push, rt: c.deps.rt }) },
  { method: "GET", path: "/trips", handler: async (c) => locations.myTrips(db(c), await c.user()) },
  { method: "GET", path: "/places", handler: async (c) => locations.listPlaces(db(c), await c.user()) },
  { method: "POST", path: "/places", handler: async (c) => locations.savePlace(db(c), await c.user(), await c.body()) },
  { method: "DELETE", path: "/places/:id", handler: async (c) => locations.deletePlace(db(c), await c.user(), c.params.id!) },
  { method: "GET", path: "/circles/:id/geofences", handler: async (c) => locations.listGeofences(db(c), await c.user(), c.params.id!) },
  { method: "POST", path: "/geofences", handler: async (c) => locations.createGeofence(db(c), await c.user(), await c.body()) },
  { method: "DELETE", path: "/geofences/:id", handler: async (c) => locations.deleteGeofence(db(c), await c.user(), c.params.id!) },

  /* ---------- drive ---------- */
  { method: "POST", path: "/routes", rateLimit: 60, handler: async (c) => { await c.user(); return roads.route(c.deps.cfg, await c.body()); } },
  { method: "GET", path: "/reports", rateLimit: 240, handler: async (c) => { await c.user(); return roads.nearbyReports(db(c), Object.fromEntries(c.query)); } },
  { method: "POST", path: "/reports", rateLimit: 20, handler: async (c) => roads.createRoadReport(db(c), await c.user(), await c.body(), c.query.get("passenger") === "1") },
  { method: "POST", path: "/reports/:id/vote", rateLimit: 60, handler: async (c) => roads.voteReport(db(c), await c.user(), { ...((await c.body()) as object), reportId: c.params.id }) },
  { method: "GET", path: "/geocode", rateLimit: 60, handler: async (c) => {
    await c.user();
    const lat = Number(c.query.get("lat")), lng = Number(c.query.get("lng"));
    return roads.geocode(c.query.get("q"), Number.isFinite(lat) && Number.isFinite(lng) && c.query.get("lat") ? { lat, lng } : undefined);
  } },
  { method: "GET", path: "/traffic", rateLimit: 120, handler: async (c) => { await c.user(); return roads.nearbyTraffic(db(c), Object.fromEntries(c.query)); } },

  /* ---------- cameras ---------- */
  { method: "GET", path: "/cameras/compatibility", handler: async (c) => cameras.compatibility(c.query.get("q") ?? "") },
  { method: "GET", path: "/properties", handler: async (c) => cameras.listProperties(db(c), await c.user()) },
  { method: "POST", path: "/properties", handler: async (c) => cameras.createProperty(db(c), await c.user(), await c.body()) },
  { method: "GET", path: "/cameras", handler: async (c) => cameras.listCameras(db(c), await c.user()) },
  { method: "POST", path: "/cameras", rateLimit: 20, handler: async (c) => cameras.addManualCamera(db(c), c.deps.cfg, await c.user(), await c.body()) },
  { method: "PATCH", path: "/cameras/:id", handler: async (c) => cameras.updateCamera(db(c), await c.user(), c.params.id!, await c.body()) },
  { method: "DELETE", path: "/cameras/:id", handler: async (c) => cameras.deleteCamera(db(c), await c.user(), c.params.id!) },
  { method: "POST", path: "/cameras/:id/share", handler: async (c) => cameras.shareCamera(db(c), await c.user(), c.params.id!, await c.body()) },
  { method: "DELETE", path: "/cameras/:id/share/:userId", handler: async (c) => cameras.revokeCameraShare(db(c), await c.user(), c.params.id!, c.params.userId!) },
  { method: "POST", path: "/cameras/:id/live", rateLimit: 90, handler: async (c) => ({ ...(await cameras.createLiveTicket(db(c), c.deps.cfg, await c.user(), c.params.id!, gatewaySecret())), gatewayUrl: process.env.CAMERA_GATEWAY_URL ?? null }) },
  { method: "GET", path: "/cameras/:id/events", handler: async (c) => cameras.cameraEvents(db(c), await c.user(), c.params.id!) },
  { method: "GET", path: "/cameras/:id/recordings", handler: async (c) => cameras.cameraRecordings(db(c), await c.user(), c.params.id!) },

  /* ---------- connected households & camera sharing ---------- */
  { method: "GET", path: "/households/homes", handler: async (c) => households.connectedHomes(db(c), await c.user()) },
  { method: "GET", path: "/households/privacy", handler: async (c) => households.privacyOverview(db(c), await c.user()) },
  { method: "PUT", path: "/households/pause", handler: async (c) => households.setSharingPaused(db(c), await c.user(), await c.body()) },
  { method: "POST", path: "/households/connections", rateLimit: 10, handler: async (c) => households.createConnection(db(c), await c.user(), c.deps.mailer, c.deps.cfg.appUrl, await c.body()) },
  { method: "POST", path: "/households/accept", rateLimit: 10, handler: async (c) => households.acceptConnection(db(c), await c.user(), await c.body()) },
  { method: "POST", path: "/households/connections/:id/revoke", handler: async (c) => households.revokeConnection(db(c), await c.user(), c.params.id!) },
  { method: "GET", path: "/cameras/:id/sharing", handler: async (c) => households.getCameraSharing(db(c), await c.user(), c.params.id!) },
  { method: "PUT", path: "/cameras/:id/sharing", handler: async (c) => households.setCameraSharing(db(c), await c.user(), c.params.id!, await c.body()) },

  /* ---------- home bridge ---------- */
  { method: "GET", path: "/bridges", handler: async (c) => cameras.listBridges(db(c), await c.user()) },
  { method: "POST", path: "/bridges", rateLimit: 10, handler: async (c) => cameras.startBridgePairing(db(c), await c.user(), await c.body()) },
  { method: "DELETE", path: "/bridges/:id", handler: async (c) => cameras.revokeBridge(db(c), await c.user(), c.params.id!) },
  { method: "POST", path: "/bridge/pair", rateLimit: 10, handler: async (c) => cameras.completeBridgePairing(db(c), await c.body()) },
  { method: "GET", path: "/bridge/whoami", rateLimit: 120, handler: async (c) => {
    const b = await cameras.authenticateBridge(db(c), c.req.headers.get("x-bridge-id"), c.req.headers.get("authorization"));
    return { bridgeId: b.bridgeId };
  } },
  { method: "GET", path: "/bridge/config", rateLimit: 60, handler: async (c) => {
    const b = await cameras.authenticateBridge(db(c), c.req.headers.get("x-bridge-id"), c.req.headers.get("authorization"));
    return cameras.bridgeConfig(db(c), c.deps.cfg, b, (s) => decryptField(s, c.deps.cfg.encryptionKeys));
  } },
  { method: "POST", path: "/bridge/report", rateLimit: 600, handler: async (c) => {
    const b = await cameras.authenticateBridge(db(c), c.req.headers.get("x-bridge-id"), c.req.headers.get("authorization"));
    return cameras.ingestBridgeReport(db(c), b, await c.body(), c.deps.push);
  } },

  /* ---------- automation ---------- */
  { method: "GET", path: "/automations", handler: async (c) => automation.listRules(db(c), await c.user()) },
  { method: "POST", path: "/automations", handler: async (c) => automation.createRule(db(c), await c.user(), await c.body()) },
  { method: "PATCH", path: "/automations/:id", handler: async (c) => automation.updateRule(db(c), await c.user(), c.params.id!, await c.body()) },
  { method: "DELETE", path: "/automations/:id", handler: async (c) => automation.deleteRule(db(c), await c.user(), c.params.id!) },

  /* ---------- safety ---------- */
  { method: "GET", path: "/safety/contacts", handler: async (c) => safety.listContacts(db(c), await c.user()) },
  { method: "POST", path: "/safety/contacts", handler: async (c) => safety.addContact(db(c), await c.user(), await c.body()) },
  { method: "DELETE", path: "/safety/contacts/:id", handler: async (c) => safety.deleteContact(db(c), await c.user(), c.params.id!) },
  { method: "POST", path: "/safety/sos", rateLimit: 10, handler: async (c) => safety.activateSos(db(c), await c.user(), await c.body(), { push: c.deps.push, mailer: c.deps.mailer, appUrl: c.deps.cfg.appUrl, rt: c.deps.rt }) },
  { method: "POST", path: "/safety/sos/cancelled", handler: async (c) => safety.logCancelledSos(db(c), await c.user(), ((await c.body()) as { trigger?: unknown }).trigger) },
  { method: "POST", path: "/safety/sos/:id/resolve", handler: async (c) => safety.resolveSos(db(c), await c.user(), c.params.id!, { push: c.deps.push }) },
  { method: "GET", path: "/safety/sos", handler: async (c) => safety.sosHistory(db(c), await c.user()) },
  { method: "GET", path: "/safety/check-ins", handler: async (c) => safety.listCheckIns(db(c), await c.user()) },
  { method: "POST", path: "/safety/check-ins", handler: async (c) => safety.scheduleCheckIn(db(c), await c.user(), await c.body()) },
  { method: "POST", path: "/safety/check-ins/:id/complete", handler: async (c) => safety.completeCheckIn(db(c), await c.user(), c.params.id!) },

  /* ---------- notifications ---------- */
  { method: "GET", path: "/notifications", rateLimit: 240, handler: async (c) => notifications.listNotifications(db(c), await c.user(), Number(c.query.get("limit") ?? 50)) },
  { method: "POST", path: "/notifications/read", handler: async (c) => notifications.markRead(db(c), await c.user(), ((await c.body()) as { ids?: unknown }).ids) },
  { method: "PUT", path: "/notifications/preferences", handler: async (c) => notifications.setPreference(db(c), await c.user(), await c.body()) },
  { method: "PUT", path: "/notifications/quiet-hours", handler: async (c) => notifications.setQuietHours(db(c), await c.user(), await c.body()) },

  /* ---------- support & abuse ---------- */
  { method: "POST", path: "/support", rateLimit: 5, handler: async (c) => {
    let u = null;
    try { u = await c.user(); } catch { /* anonymous support allowed */ }
    return admin.fileSupportRequest(db(c), u, await c.body());
  } },
  { method: "POST", path: "/abuse-reports", rateLimit: 10, handler: async (c) => admin.fileAbuseReport(db(c), await c.user(), await c.body()) },

  /* ---------- admin ---------- */
  { method: "GET", path: "/admin/overview", handler: async (c) => admin.overview(db(c), await c.user()) },
  { method: "GET", path: "/admin/users", handler: async (c) => admin.searchUsers(db(c), await c.user(), c.query.get("q") ?? "") },
  { method: "PUT", path: "/admin/users/:userId/status", handler: async (c) => admin.setUserStatus(db(c), await c.user(), c.params.userId!, await c.body()) },
  { method: "GET", path: "/admin/reports/pending", handler: async (c) => admin.pendingReports(db(c), await c.user()) },
  { method: "POST", path: "/admin/reports/moderate", handler: async (c) => admin.moderate(db(c), await c.user(), await c.body()) },
  { method: "GET", path: "/admin/abuse", handler: async (c) => admin.abuseQueue(db(c), await c.user()) },
  { method: "GET", path: "/admin/support", handler: async (c) => admin.supportQueue(db(c), await c.user()) },
  { method: "GET", path: "/admin/flags", handler: async (c) => admin.listFlags(db(c), await c.user()) },
  { method: "PUT", path: "/admin/flags", handler: async (c) => admin.setFlag(db(c), await c.user(), await c.body()) },
  { method: "GET", path: "/admin/audit", handler: async (c) => admin.auditLog(db(c), await c.user()) },

  /* ---------- cron (Vercel) ---------- */
  { method: "GET", path: "/cron/maintenance", rateLimit: 5, handler: async (c) => {
    if (!process.env.CRON_SECRET || c.req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) throw new AppError(401, "unauthorized", "Cron only");
    const [del, purge] = [await account.executeDueDeletions(db(c)), await account.purgeLocationHistory(db(c), Number(process.env.LOCATION_HISTORY_RETENTION_DAYS ?? 30))];
    const checkIns = await safety.escalateMissedCheckIns(db(c), c.deps.push);
    return { deletions: del, locationHistory: purge, checkIns };
  } },
];
