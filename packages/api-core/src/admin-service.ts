import { and, desc, eq, gt, sql } from "drizzle-orm";
import type { Db } from "@around-you/database";
import { tables as t } from "@around-you/database";
import { adminCan, type AdminPermission } from "@around-you/authentication";
import { z } from "zod";
import { audit, forbidden, parse, type AuthContext } from "./core";
import { moderateReport } from "./roads-service";

export function requireAdmin(ctx: AuthContext, p: AdminPermission) {
  if (!adminCan(ctx.roles, p)) throw forbidden("Admin permission required");
  if (!ctx.mfa) throw forbidden("Admin actions require two-step verification on this session.");
}

/** Aggregate counts only — no locations, no camera feeds. */
export async function overview(db: Db, ctx: AuthContext) {
  requireAdmin(ctx, "health.read");
  const day = new Date(Date.now() - 86_400_000);
  const [[users], [devices], [cams], [reports], [notifs], [bridges]] = await Promise.all([
    db.select({ total: sql<number>`count(*)::int`, active: sql<number>`count(*) filter (where ${t.users.status}='active')::int` }).from(t.users),
    db.select({ total: sql<number>`count(*)::int`, ios: sql<number>`count(*) filter (where ${t.devices.platform}='ios')::int`, android: sql<number>`count(*) filter (where ${t.devices.platform}='android')::int`, web: sql<number>`count(*) filter (where ${t.devices.platform}='web')::int` }).from(t.devices),
    db.select({ total: sql<number>`count(*)::int`, online: sql<number>`count(*) filter (where ${t.cameras.status}='online')::int` }).from(t.cameras),
    db.select({ active: sql<number>`count(*) filter (where ${t.roadReports.status}='active')::int`, pending: sql<number>`count(*) filter (where ${t.roadReports.status}='pending_moderation')::int` }).from(t.roadReports),
    db.select({ day: sql<number>`count(*)::int`, failed: sql<number>`count(*) filter (where ${t.notifications.pushStatus}='failed')::int` }).from(t.notifications).where(gt(t.notifications.createdAt, day)),
    db.select({ total: sql<number>`count(*)::int`, seenToday: sql<number>`count(*) filter (where ${t.homeBridges.lastSeenAt} > ${day})::int` }).from(t.homeBridges),
  ]);
  const size = await db.execute(sql`select pg_database_size(current_database())::bigint as bytes`);
  return { users, devices, cameras: cams, roadReports: reports, notifications24h: notifs, bridges, databaseBytes: Number((size as unknown as { rows?: Array<{ bytes: string }> }).rows?.[0]?.bytes ?? (size as unknown as Array<{ bytes: string }>)[0]?.bytes ?? 0) };
}

export async function searchUsers(db: Db, ctx: AuthContext, q: string) {
  requireAdmin(ctx, "users.read_basic");
  const rows = await db.select({ id: t.users.id, email: t.users.email, status: t.users.status, createdAt: t.users.createdAt }).from(t.users)
    .where(sql`${t.users.email} ilike ${"%" + q.replace(/[%_]/g, "") + "%"}`).limit(25);
  await audit(db, { actorId: ctx.userId, actorRole: ctx.roles.join(","), action: "admin.user_search", metadata: { q } });
  return rows;
}

export async function setUserStatus(db: Db, ctx: AuthContext, userId: string, input: unknown) {
  requireAdmin(ctx, "users.suspend");
  const { status, reason } = parse(z.object({ status: z.enum(["active", "suspended"]), reason: z.string().min(5).max(500) }), input);
  await db.update(t.users).set({ status }).where(eq(t.users.id, userId));
  if (status === "suspended") await db.update(t.authSessions).set({ revokedAt: new Date() }).where(eq(t.authSessions.userId, userId));
  await audit(db, { actorId: ctx.userId, actorRole: ctx.roles.join(","), action: `admin.user_${status}`, targetKind: "user", targetId: userId, metadata: { reason } });
  return { saved: true };
}

export async function pendingReports(db: Db, ctx: AuthContext) {
  requireAdmin(ctx, "reports.moderate");
  return db.select({ id: t.roadReports.id, type: t.roadReports.type, note: t.roadReports.note, createdAt: t.roadReports.createdAt, rejections: t.roadReports.rejections })
    .from(t.roadReports).where(eq(t.roadReports.status, "pending_moderation")).orderBy(desc(t.roadReports.createdAt)).limit(100);
}
export async function moderate(db: Db, ctx: AuthContext, input: unknown) {
  requireAdmin(ctx, "reports.moderate");
  const d = parse(z.object({ ids: z.array(z.string().uuid()).min(1).max(100), action: z.enum(["approve", "remove"]) }), input);
  const r = await moderateReport(db, d.ids, d.action);
  await audit(db, { actorId: ctx.userId, actorRole: ctx.roles.join(","), action: `admin.reports_${d.action}`, metadata: { ids: d.ids } });
  return r;
}

export async function listFlags(db: Db, ctx: AuthContext) {
  requireAdmin(ctx, "health.read");
  return db.select().from(t.featureFlags);
}
export async function setFlag(db: Db, ctx: AuthContext, input: unknown) {
  requireAdmin(ctx, "flags.write");
  const d = parse(z.object({ key: z.string().regex(/^[a-z0-9_]{2,40}$/), enabled: z.boolean(), rolloutPct: z.number().int().min(0).max(100).default(100) }), input);
  await db.insert(t.featureFlags).values({ ...d, updatedBy: ctx.userId }).onConflictDoUpdate({ target: t.featureFlags.key, set: { enabled: d.enabled, rolloutPct: d.rolloutPct, updatedBy: ctx.userId, updatedAt: new Date() } });
  await audit(db, { actorId: ctx.userId, action: "admin.flag_set", targetKind: "flag", targetId: d.key, metadata: d });
  return { saved: true };
}

export async function auditLog(db: Db, ctx: AuthContext) {
  requireAdmin(ctx, "audit.read");
  return db.select().from(t.securityAuditLogs).orderBy(desc(t.securityAuditLogs.createdAt)).limit(200);
}

export async function abuseQueue(db: Db, ctx: AuthContext) {
  requireAdmin(ctx, "reports.moderate");
  return db.select().from(t.abuseReports).where(eq(t.abuseReports.status, "open")).orderBy(desc(t.abuseReports.createdAt)).limit(100);
}

export async function fileAbuseReport(db: Db, ctx: AuthContext, input: unknown) {
  const d = parse(z.object({ subjectKind: z.enum(["user", "road_report", "circle"]), subjectId: z.string().max(64), reason: z.enum(["harassment", "stalking", "spam", "false_report", "other"]), details: z.string().max(1000).optional() }), input);
  await db.insert(t.abuseReports).values({ reporterId: ctx.userId, ...d });
  return { received: true };
}

export async function fileSupportRequest(db: Db, ctx: AuthContext | null, input: unknown) {
  const d = parse(z.object({ subject: z.string().trim().min(3).max(120), body: z.string().trim().min(10).max(4000) }), input);
  await db.insert(t.supportRequests).values({ userId: ctx?.userId ?? null, ...d });
  return { received: true };
}

export async function supportQueue(db: Db, ctx: AuthContext) {
  requireAdmin(ctx, "users.read_basic");
  return db.select().from(t.supportRequests).where(and(eq(t.supportRequests.status, "open"))).orderBy(desc(t.supportRequests.createdAt)).limit(100);
}
