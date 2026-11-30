import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import type { Db } from "@around-you/database";
import { tables as t } from "@around-you/database";
import {
  burnPasswordCheck, childAccountAllowed, decryptField, encryptField, hashPassword, isLocked, issueRefresh, newTotpSecret,
  onLoginFailure, oneTimeToken, otpauthUri, rotateRefresh, sha256, signAccessToken, verifyAccessToken, verifyPassword,
  verifyTotp, type RefreshStore,
} from "@around-you/authentication";
import { loginInput, password as passwordSchema, registerInput } from "@around-you/shared-types";
import { z } from "zod";
import { AppError, audit, badRequest, parse, unauthorized, type AuthContext, type Config, type Mailer } from "./core";

export function refreshStore(db: Db): RefreshStore {
  return {
    async findByHash(h) {
      const [r] = await db.select().from(t.refreshTokens).where(eq(t.refreshTokens.tokenHash, h)).limit(1);
      return r ? { ...r, expiresAt: r.expiresAt.toISOString(), usedAt: r.usedAt?.toISOString() ?? null, revokedAt: r.revokedAt?.toISOString() ?? null } : null;
    },
    async markUsed(id, at) { await db.update(t.refreshTokens).set({ usedAt: new Date(at) }).where(eq(t.refreshTokens.id, id)); },
    async insert(r) {
      const [row] = await db.insert(t.refreshTokens).values({ ...r, expiresAt: new Date(r.expiresAt), usedAt: null, revokedAt: null }).returning();
      return { ...row!, expiresAt: row!.expiresAt.toISOString(), usedAt: null, revokedAt: null };
    },
    async revokeFamily(f, at) { await db.update(t.refreshTokens).set({ revokedAt: new Date(at) }).where(eq(t.refreshTokens.familyId, f)); },
    async isSessionActive(sid) {
      const [s] = await db.select({ r: t.authSessions.revokedAt }).from(t.authSessions).where(eq(t.authSessions.id, sid)).limit(1);
      return !!s && !s.r;
    },
  };
}

async function issueSession(db: Db, cfg: Config, user: { id: string; platformRoles: string[] }, o: { deviceId: string | null; mfa: boolean; ipHash: string | null; ua: string | null }) {
  const [session] = await db.insert(t.authSessions).values({ userId: user.id, deviceId: o.deviceId, mfaPassed: o.mfa, ipHash: o.ipHash, userAgent: o.ua?.slice(0, 200) ?? null }).returning();
  const refreshToken = await issueRefresh(refreshStore(db), session!.id, randomUUID());
  const accessToken = await signAccessToken({ sub: user.id, sid: session!.id, did: o.deviceId ?? undefined, roles: user.platformRoles, mfa: o.mfa }, cfg.jwtSecret);
  return { accessToken, refreshToken, sessionId: session!.id };
}

export async function register(db: Db, cfg: Config, mailer: Mailer, input: unknown, meta: { ipHash: string | null }) {
  const data = parse(registerInput, input);
  if (!childAccountAllowed({ ageAttestation: data.ageAttestation, guardianConsentRecordId: null })) {
    throw new AppError(403, "guardian_required", "Accounts for children under 13 must be created by a parent or guardian from their own account.");
  }
  const existing = await db.select({ id: t.users.id }).from(t.users).where(sql`lower(${t.users.email}) = ${data.email}`).limit(1);
  if (existing.length) {
    // Don't reveal whether the email exists; tell the owner instead.
    await mailer.send(data.email, "Around You sign-up attempt", "Someone tried to create an Around You account with this email. If it was you, sign in or reset your password.");
    return { userId: null, verificationSent: true };
  }
  const [user] = await db.insert(t.users).values({ email: data.email, passwordHash: await hashPassword(data.password), ageAttestation: data.ageAttestation }).returning();
  await db.insert(t.userProfiles).values({ userId: user!.id, displayName: data.displayName, enabledFeatures: { people: false, drive: true, cameras: false, safety: true } });
  await db.insert(t.consentRecords).values([
    { userId: user!.id, kind: "terms", version: data.acceptedTermsVersion, granted: true },
    { userId: user!.id, kind: "privacy", version: data.acceptedTermsVersion, granted: true },
  ]);
  await sendEmailVerification(db, cfg, mailer, user!.id, data.email);
  await audit(db, { actorId: user!.id, action: "auth.register", ipHash: meta.ipHash });
  return { userId: user!.id, verificationSent: true };
}

export async function sendEmailVerification(db: Db, cfg: Config, mailer: Mailer, userId: string, email: string) {
  const ot = oneTimeToken(60 * 24);
  await db.insert(t.verificationTokens).values({ userId, purpose: "email_verify", tokenHash: ot.hash, expiresAt: new Date(ot.expiresAt) });
  await mailer.send(email, "Verify your Around You email", `Confirm your email: ${cfg.appUrl}/verify-email?token=${ot.token}\nThis link expires in 24 hours.`);
}

async function consumeToken(db: Db, purpose: string, token: string) {
  const [row] = await db.select().from(t.verificationTokens)
    .where(and(eq(t.verificationTokens.tokenHash, sha256(token)), eq(t.verificationTokens.purpose, purpose), isNull(t.verificationTokens.usedAt), gt(t.verificationTokens.expiresAt, new Date())))
    .limit(1);
  if (!row) throw badRequest("This link is invalid or has expired.");
  await db.update(t.verificationTokens).set({ usedAt: new Date() }).where(eq(t.verificationTokens.id, row.id));
  return row;
}

export async function verifyEmail(db: Db, token: string) {
  const row = await consumeToken(db, "email_verify", token);
  await db.update(t.users).set({ emailVerifiedAt: new Date() }).where(eq(t.users.id, row.userId));
  return { verified: true };
}

export async function login(db: Db, cfg: Config, input: unknown, meta: { ipHash: string | null; ua: string | null }) {
  const data = parse(loginInput, input);
  const [user] = await db.select().from(t.users).where(and(sql`lower(${t.users.email}) = ${data.email}`, isNull(t.users.deletedAt))).limit(1);
  const generic = new AppError(401, "invalid_credentials", "Email or password is incorrect.");
  if (!user || !user.passwordHash) {
    await burnPasswordCheck(data.password);
    throw generic;
  }
  const lockState = { failures: user.failedLogins, lockedUntil: user.lockedUntil?.getTime() ?? null };
  if (isLocked(lockState)) throw new AppError(429, "locked", "Too many attempts. Try again later or reset your password.");
  if (user.status === "suspended") throw new AppError(403, "suspended", "This account is suspended. Contact support.");
  if (!(await verifyPassword(user.passwordHash, data.password))) {
    const next = onLoginFailure(lockState);
    await db.update(t.users).set({ failedLogins: next.failures, lockedUntil: next.lockedUntil ? new Date(next.lockedUntil) : null }).where(eq(t.users.id, user.id));
    await audit(db, { actorId: user.id, action: "auth.login_failed", ipHash: meta.ipHash });
    throw generic;
  }
  let mfa = false;
  if (user.mfaEnabledAt && user.mfaTotpSecretEnc) {
    if (!data.mfaCode) throw new AppError(401, "mfa_required", "Enter the 6-digit code from your authenticator app.");
    const secret = decryptField(user.mfaTotpSecretEnc, cfg.encryptionKeys);
    const v = verifyTotp(secret, data.mfaCode, Date.now(), user.mfaLastStep ?? undefined);
    if (!v.ok) throw new AppError(401, "mfa_invalid", "That code didn't work. Try the newest code.");
    await db.update(t.users).set({ mfaLastStep: v.step }).where(eq(t.users.id, user.id));
    mfa = true;
  }
  await db.update(t.users).set({ failedLogins: 0, lockedUntil: null }).where(eq(t.users.id, user.id));
  const [device] = await db.insert(t.devices).values({ userId: user.id, name: data.deviceName ?? `${data.platform} device`, platform: data.platform, lastSeenAt: new Date() }).returning();
  const s = await issueSession(db, cfg, user, { deviceId: device!.id, mfa, ipHash: meta.ipHash, ua: meta.ua });
  await audit(db, { actorId: user.id, action: "auth.login", targetKind: "session", targetId: s.sessionId, ipHash: meta.ipHash });
  return { ...s, deviceId: device!.id, emailVerified: !!user.emailVerifiedAt };
}

export async function refresh(db: Db, cfg: Config, refreshToken: unknown) {
  if (typeof refreshToken !== "string" || refreshToken.length < 20) throw unauthorized();
  const r = await rotateRefresh(refreshStore(db), refreshToken);
  if (!r.ok) {
    if (r.reason === "reused") await audit(db, { action: "auth.refresh_reuse_detected", metadata: { note: "token family revoked" } });
    throw unauthorized("Session expired. Please sign in again.");
  }
  const [s] = await db.select({ userId: t.authSessions.userId, deviceId: t.authSessions.deviceId, mfa: t.authSessions.mfaPassed, roles: t.users.platformRoles, status: t.users.status })
    .from(t.authSessions).innerJoin(t.users, eq(t.users.id, t.authSessions.userId)).where(eq(t.authSessions.id, r.sessionId)).limit(1);
  if (!s || s.status !== "active") throw unauthorized();
  await db.update(t.authSessions).set({ lastUsedAt: new Date() }).where(eq(t.authSessions.id, r.sessionId));
  const accessToken = await signAccessToken({ sub: s.userId, sid: r.sessionId, did: s.deviceId ?? undefined, roles: s.roles, mfa: s.mfa }, cfg.jwtSecret);
  return { accessToken, refreshToken: r.refreshToken };
}

/** Verifies JWT and that the session hasn't been revoked (revocation is immediate). */
export async function authenticate(db: Db, cfg: Config, authorization: string | null): Promise<AuthContext> {
  const token = authorization?.startsWith("Bearer ") ? authorization.slice(7) : null;
  if (!token) throw unauthorized();
  let claims;
  try {
    claims = await verifyAccessToken(token, cfg.jwtSecret);
  } catch {
    throw unauthorized("Session expired");
  }
  const [s] = await db.select({ revokedAt: t.authSessions.revokedAt }).from(t.authSessions).where(eq(t.authSessions.id, claims.sid)).limit(1);
  if (!s || s.revokedAt) throw unauthorized("Session revoked");
  return { userId: claims.sub, sessionId: claims.sid, roles: claims.roles, mfa: claims.mfa, deviceId: claims.did };
}

export async function logout(db: Db, ctx: AuthContext) {
  await db.update(t.authSessions).set({ revokedAt: new Date() }).where(eq(t.authSessions.id, ctx.sessionId));
  return { signedOut: true };
}

export async function listSessions(db: Db, ctx: AuthContext) {
  const rows = await db.select({ id: t.authSessions.id, createdAt: t.authSessions.createdAt, lastUsedAt: t.authSessions.lastUsedAt, userAgent: t.authSessions.userAgent, deviceName: t.devices.name, platform: t.devices.platform })
    .from(t.authSessions).leftJoin(t.devices, eq(t.devices.id, t.authSessions.deviceId))
    .where(and(eq(t.authSessions.userId, ctx.userId), isNull(t.authSessions.revokedAt))).orderBy(desc(t.authSessions.createdAt));
  return rows.map((r) => ({ ...r, current: r.id === ctx.sessionId }));
}

export async function revokeSession(db: Db, ctx: AuthContext, sessionId: string) {
  const res = await db.update(t.authSessions).set({ revokedAt: new Date() })
    .where(and(eq(t.authSessions.id, sessionId), eq(t.authSessions.userId, ctx.userId))).returning({ id: t.authSessions.id });
  if (!res.length) throw new AppError(404, "not_found", "Session not found");
  await audit(db, { actorId: ctx.userId, action: "auth.session_revoked", targetKind: "session", targetId: sessionId });
  return { revoked: true };
}

export async function forgotPassword(db: Db, cfg: Config, mailer: Mailer, email: unknown) {
  const e = z.string().email().parse(email).toLowerCase();
  const [user] = await db.select({ id: t.users.id }).from(t.users).where(and(sql`lower(${t.users.email}) = ${e}`, isNull(t.users.deletedAt))).limit(1);
  if (user) {
    const ot = oneTimeToken(30);
    await db.insert(t.verificationTokens).values({ userId: user.id, purpose: "password_reset", tokenHash: ot.hash, expiresAt: new Date(ot.expiresAt) });
    await mailer.send(e, "Reset your Around You password", `Reset your password: ${cfg.appUrl}/reset-password?token=${ot.token}\nThis link expires in 30 minutes. If you didn't ask for this, ignore this email.`);
  }
  return { sent: true }; // same response either way
}

export async function resetPassword(db: Db, input: unknown) {
  const { token, password } = parse(z.object({ token: z.string().min(20), password: passwordSchema }), input);
  const row = await consumeToken(db, "password_reset", token);
  await db.update(t.users).set({ passwordHash: await hashPassword(password), failedLogins: 0, lockedUntil: null }).where(eq(t.users.id, row.userId));
  // Sign out everywhere after a reset.
  await db.update(t.authSessions).set({ revokedAt: new Date() }).where(and(eq(t.authSessions.userId, row.userId), isNull(t.authSessions.revokedAt)));
  await audit(db, { actorId: row.userId, action: "auth.password_reset" });
  return { reset: true };
}

export async function beginMfaSetup(db: Db, cfg: Config, ctx: AuthContext) {
  const [u] = await db.select({ email: t.users.email, mfaEnabledAt: t.users.mfaEnabledAt }).from(t.users).where(eq(t.users.id, ctx.userId));
  if (u?.mfaEnabledAt) throw badRequest("Two-step verification is already on.");
  const secret = newTotpSecret();
  await db.update(t.users).set({ mfaTotpSecretEnc: encryptField(secret, cfg.encryptionKeys[cfg.activeKeyId]!, cfg.activeKeyId) }).where(eq(t.users.id, ctx.userId));
  return { secret, otpauthUri: otpauthUri(secret, u!.email) };
}

export async function confirmMfaSetup(db: Db, cfg: Config, ctx: AuthContext, code: unknown) {
  const c = z.string().regex(/^\d{6}$/).parse(code);
  const [u] = await db.select({ enc: t.users.mfaTotpSecretEnc }).from(t.users).where(eq(t.users.id, ctx.userId));
  if (!u?.enc) throw badRequest("Start setup first.");
  const v = verifyTotp(decryptField(u.enc, cfg.encryptionKeys), c);
  if (!v.ok) throw new AppError(400, "mfa_invalid", "That code didn't match. Check your phone's clock and try again.");
  await db.update(t.users).set({ mfaEnabledAt: new Date(), mfaLastStep: v.step }).where(eq(t.users.id, ctx.userId));
  await audit(db, { actorId: ctx.userId, action: "auth.mfa_enabled" });
  return { enabled: true };
}

export async function registerPushToken(db: Db, ctx: AuthContext, input: unknown) {
  const d = parse(z.object({ pushToken: z.string().min(10).max(300), locationPermission: z.enum(["always", "when_in_use", "denied", "unknown"]).optional(), appVersion: z.string().max(40).optional(), osVersion: z.string().max(40).optional() }), input);
  if (!ctx.deviceId) throw badRequest("No device on this session");
  await db.update(t.devices).set({ ...d, lastSeenAt: new Date() }).where(and(eq(t.devices.id, ctx.deviceId), eq(t.devices.userId, ctx.userId)));
  return { saved: true };
}
