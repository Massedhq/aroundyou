import { describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import {
  adminCan, canCircle, canEditSharing, canViewHistory, canViewLocation, childAccountAllowed, decryptField, encryptField,
  hashPassword, inviteCode, isLocked, issueRefresh, memoryRefreshStore, newTotpSecret, onLoginFailure, rotateRefresh,
  signAccessToken, totp, verifyAccessToken, verifyPassword, verifyTotp, base32Decode, base32Encode, type Membership,
} from "./index";

const SECRET = "test-secret-test-secret-test-secret-123";

describe("passwords", () => {
  it("hashes with argon2id and verifies", async () => {
    const h = await hashPassword("correct horse 42");
    expect(h.startsWith("$argon2id$")).toBe(true);
    expect(await verifyPassword(h, "correct horse 42")).toBe(true);
    expect(await verifyPassword(h, "wrong")).toBe(false);
    expect(await verifyPassword("garbage", "x")).toBe(false);
  });
  it("locks out with exponential backoff after 5 failures", () => {
    let s = { failures: 0, lockedUntil: null as number | null };
    for (let i = 0; i < 4; i++) s = onLoginFailure(s, 0);
    expect(isLocked(s, 0)).toBe(false);
    s = onLoginFailure(s, 0);
    expect(isLocked(s, 1000)).toBe(true);
    expect(isLocked(s, 61_000)).toBe(false);
  });
});

describe("access tokens", () => {
  it("round-trips claims", async () => {
    const t = await signAccessToken({ sub: "u1", sid: "s1", roles: ["user"], mfa: true }, SECRET);
    expect(await verifyAccessToken(t, SECRET)).toMatchObject({ sub: "u1", sid: "s1", mfa: true });
  });
  it("rejects expired and tampered tokens", async () => {
    const t = await signAccessToken({ sub: "u1", sid: "s1", roles: [], mfa: false }, SECRET, Date.now() - 3600_000);
    await expect(verifyAccessToken(t, SECRET)).rejects.toThrow();
    const good = await signAccessToken({ sub: "u1", sid: "s1", roles: [], mfa: false }, SECRET);
    await expect(verifyAccessToken(good, SECRET + "x")).rejects.toThrow();
  });
  it("refuses weak secrets", async () => {
    await expect(signAccessToken({ sub: "u", sid: "s", roles: [], mfa: false }, "short")).rejects.toThrow();
  });
});

describe("refresh rotation", () => {
  it("rotates once; reuse revokes the family", async () => {
    const store = memoryRefreshStore();
    const t1 = await issueRefresh(store, "s1", "f1");
    const r1 = await rotateRefresh(store, t1);
    expect(r1.ok).toBe(true);
    expect((await rotateRefresh(store, t1))).toEqual({ ok: false, reason: "reused" });
    // the legit new token is now also dead
    expect(await rotateRefresh(store, (r1 as { refreshToken: string }).refreshToken)).toEqual({ ok: false, reason: "revoked" });
  });
  it("session revocation kills refresh", async () => {
    const store = memoryRefreshStore();
    const t = await issueRefresh(store, "s2", "f2");
    store.revokedSessions.add("s2");
    expect(await rotateRefresh(store, t)).toEqual({ ok: false, reason: "revoked" });
  });
  it("invalid token", async () => {
    expect(await rotateRefresh(memoryRefreshStore(), "nope")).toEqual({ ok: false, reason: "invalid" });
  });
});

describe("MFA (TOTP)", () => {
  it("matches RFC 6238 test vector", () => {
    const secret = base32Encode(Buffer.from("12345678901234567890"));
    expect(totp(secret, 59_000, 30, 8)).toBe("94287082");
    expect(totp(secret, 1111111109_000, 30, 8)).toBe("07081804");
  });
  it("verifies with drift and blocks replay", () => {
    const s = newTotpSecret();
    const now = Date.now();
    const code = totp(s, now);
    const v = verifyTotp(s, code, now);
    expect(v.ok).toBe(true);
    expect(verifyTotp(s, code, now, v.step).ok).toBe(false);
    expect(verifyTotp(s, "000000", now).ok).toBe(code === "000000");
  });
  it("base32 round-trip", () => {
    const b = randomBytes(20);
    expect(base32Decode(base32Encode(b)).equals(b)).toBe(true);
  });
});

describe("field encryption", () => {
  const k1 = randomBytes(32).toString("base64");
  it("round-trips and supports key rotation lookup", () => {
    const c = encryptField("rtsp-password", k1, "k1");
    expect(c).not.toContain("rtsp-password");
    expect(decryptField(c, { k1, k2: randomBytes(32).toString("base64") })).toBe("rtsp-password");
  });
  it("detects tampering", () => {
    const c = encryptField("secret", k1).split(".");
    c[3] = c[3]!.slice(0, -2) + (c[3]!.endsWith("A") ? "BB" : "AA");
    expect(() => decryptField(c.join("."), { k1 })).toThrow();
  });
});

describe("location sharing policy", () => {
  const mem: Membership[] = [
    { circleId: "c", userId: "mom", role: "owner", status: "active" },
    { circleId: "c", userId: "teen", role: "member", status: "active" },
    { circleId: "c", userId: "gone", role: "member", status: "removed" },
  ];
  const sharing = { circleId: "c", userId: "teen", precision: "precise" as const, shareSpeed: true, shareBattery: true, expiresAt: null };
  const noBlock = () => false;
  it("visible when both active and sharing on", () => {
    expect(canViewLocation({ viewerId: "mom", subjectId: "teen", circleId: "c", memberships: mem, sharing, blocked: noBlock })).toMatchObject({ visible: true, precision: "precise" });
  });
  it("hidden when paused, expired, blocked, or removed", () => {
    expect(canViewLocation({ viewerId: "mom", subjectId: "teen", circleId: "c", memberships: mem, sharing: { ...sharing, precision: "paused" }, blocked: noBlock })).toMatchObject({ visible: false, reason: "sharing_paused" });
    expect(canViewLocation({ viewerId: "mom", subjectId: "teen", circleId: "c", memberships: mem, sharing: { ...sharing, expiresAt: "2020-01-01T00:00:00Z" }, blocked: noBlock })).toMatchObject({ reason: "sharing_expired" });
    expect(canViewLocation({ viewerId: "mom", subjectId: "teen", circleId: "c", memberships: mem, sharing, blocked: () => true })).toMatchObject({ reason: "blocked" });
    expect(canViewLocation({ viewerId: "gone", subjectId: "teen", circleId: "c", memberships: mem, sharing, blocked: noBlock })).toMatchObject({ reason: "not_in_circle" });
  });
  it("sharing settings for another circle do not leak", () => {
    expect(canViewLocation({ viewerId: "mom", subjectId: "teen", circleId: "c", memberships: mem, sharing: { ...sharing, circleId: "other" }, blocked: noBlock }).visible).toBe(false);
  });
  it("nobody can change another person's sharing — including owners", () => {
    expect(canEditSharing("mom", "teen")).toBe(false);
    expect(canEditSharing("teen", "teen")).toBe(true);
  });
  it("circle roles", () => {
    expect(canCircle("owner", "delete_circle")).toBe(true);
    expect(canCircle("member", "invite")).toBe(false);
    expect(canCircle("admin", "remove_member", { targetRole: "owner" })).toBe(false);
    expect(canCircle(undefined, "invite")).toBe(false);
    expect(canViewHistory("owner", false)).toBe(false);
    expect(canViewHistory("owner", true)).toBe(true);
  });
  it("under-13 requires guardian consent", () => {
    expect(childAccountAllowed({ ageAttestation: "guardian_managed", guardianConsentRecordId: null })).toBe(false);
    expect(childAccountAllowed({ ageAttestation: "guardian_managed", guardianConsentRecordId: "rec" })).toBe(true);
  });
  it("admins have no location/camera permissions", () => {
    expect(adminCan(["admin:support"], "users.read_basic")).toBe(true);
    expect(adminCan(["admin:support"], "users.suspend")).toBe(false);
    expect(adminCan(["user"], "health.read")).toBe(false);
  });
  it("invite codes avoid ambiguous characters", () => {
    for (let i = 0; i < 50; i++) expect(inviteCode()).toMatch(/^[A-HJ-NP-Z2-9]{8}$/);
  });
});
