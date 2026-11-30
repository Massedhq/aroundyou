import { SignJWT, jwtVerify } from "jose";
import { randomToken, sha256 } from "./crypto";

export interface AccessClaims {
  sub: string; // user id
  sid: string; // session id (revocable)
  did?: string; // device id
  roles: string[]; // platform roles, e.g. ["user"] or ["user","admin:support"]
  mfa: boolean;
}

const ISSUER = "around-you";
const AUDIENCE = "around-you-api";
export const ACCESS_TTL_SEC = 15 * 60;
export const REFRESH_TTL_DAYS = 30;

const key = (secret: string) => {
  if (!secret || secret.length < 32) throw new Error("AUTH_JWT_SECRET must be at least 32 characters");
  return new TextEncoder().encode(secret);
};

export async function signAccessToken(c: AccessClaims, secret: string, now = Date.now()): Promise<string> {
  return new SignJWT({ sid: c.sid, did: c.did, roles: c.roles, mfa: c.mfa })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(c.sub)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt(Math.floor(now / 1000))
    .setExpirationTime(Math.floor(now / 1000) + ACCESS_TTL_SEC)
    .sign(key(secret));
}

export async function verifyAccessToken(token: string, secret: string, now = Date.now()): Promise<AccessClaims> {
  const { payload } = await jwtVerify(token, key(secret), {
    issuer: ISSUER,
    audience: AUDIENCE,
    currentDate: new Date(now),
    algorithms: ["HS256"],
  });
  return {
    sub: String(payload.sub),
    sid: String(payload.sid),
    did: payload.did ? String(payload.did) : undefined,
    roles: Array.isArray(payload.roles) ? (payload.roles as string[]) : [],
    mfa: payload.mfa === true,
  };
}

/* ---------------- Refresh token rotation with reuse detection ---------------- */

export interface StoredRefresh {
  id: string;
  sessionId: string;
  tokenHash: string;
  familyId: string;
  expiresAt: string;
  usedAt: string | null;
  revokedAt: string | null;
}

export interface RefreshStore {
  findByHash(hash: string): Promise<StoredRefresh | null>;
  markUsed(id: string, at: string): Promise<void>;
  insert(r: Omit<StoredRefresh, "id">): Promise<StoredRefresh>;
  revokeFamily(familyId: string, at: string): Promise<void>;
  isSessionActive(sessionId: string): Promise<boolean>;
}

export type RotateResult =
  | { ok: true; refreshToken: string; sessionId: string }
  | { ok: false; reason: "invalid" | "expired" | "reused" | "revoked" };

export async function issueRefresh(store: RefreshStore, sessionId: string, familyId: string, now = new Date()) {
  const token = randomToken(32);
  await store.insert({
    sessionId,
    familyId,
    tokenHash: sha256(token),
    expiresAt: new Date(now.getTime() + REFRESH_TTL_DAYS * 86_400_000).toISOString(),
    usedAt: null,
    revokedAt: null,
  });
  return token;
}

/** A used refresh token presented again means theft: revoke the whole family. */
export async function rotateRefresh(store: RefreshStore, presented: string, now = new Date()): Promise<RotateResult> {
  const row = await store.findByHash(sha256(presented));
  if (!row) return { ok: false, reason: "invalid" };
  if (row.revokedAt || !(await store.isSessionActive(row.sessionId))) return { ok: false, reason: "revoked" };
  if (row.usedAt) {
    await store.revokeFamily(row.familyId, now.toISOString());
    return { ok: false, reason: "reused" };
  }
  if (Date.parse(row.expiresAt) <= now.getTime()) return { ok: false, reason: "expired" };
  await store.markUsed(row.id, now.toISOString());
  const refreshToken = await issueRefresh(store, row.sessionId, row.familyId, now);
  return { ok: true, refreshToken, sessionId: row.sessionId };
}

export function memoryRefreshStore(): RefreshStore & { rows: StoredRefresh[]; revokedSessions: Set<string> } {
  const rows: StoredRefresh[] = [];
  const revokedSessions = new Set<string>();
  let n = 0;
  return {
    rows,
    revokedSessions,
    async findByHash(h) { return rows.find((r) => r.tokenHash === h) ?? null; },
    async markUsed(id, at) { const r = rows.find((x) => x.id === id); if (r) r.usedAt = at; },
    async insert(r) { const row = { ...r, id: String(++n) }; rows.push(row); return row; },
    async revokeFamily(f, at) { rows.filter((r) => r.familyId === f).forEach((r) => (r.revokedAt = at)); },
    async isSessionActive(s) { return !revokedSessions.has(s); },
  };
}

/* ---------------- One-time tokens (email verify, password reset, invites) ---------------- */

export function oneTimeToken(ttlMinutes: number, now = new Date()) {
  const token = randomToken(32);
  return { token, hash: sha256(token), expiresAt: new Date(now.getTime() + ttlMinutes * 60_000).toISOString() };
}

/** Human-friendly invite code without ambiguous characters (no 0/O/1/I). */
export function inviteCode(len = 8): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join("");
}
