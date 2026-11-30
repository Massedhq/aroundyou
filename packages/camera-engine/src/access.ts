/**
 * Camera access authorization + recording retention. Pure functions so
 * the web API, realtime service and home bridge share identical rules.
 */
export type CameraRole = "owner" | "manager" | "viewer";
export type CameraAction = "view_live" | "view_recordings" | "download" | "control" | "configure" | "share" | "delete";

const MATRIX: Record<CameraRole, CameraAction[]> = {
  owner: ["view_live", "view_recordings", "download", "control", "configure", "share", "delete"],
  manager: ["view_live", "view_recordings", "download", "control", "configure"],
  viewer: ["view_live", "view_recordings"],
};

export interface CameraGrant {
  userId: string;
  cameraId: string;
  role: CameraRole;
  /** Optional time window, e.g. a house-sitter's access */
  validFrom?: string | null;
  validUntil?: string | null;
  revokedAt?: string | null;
}

export interface AccessContext {
  userId: string;
  cameraId: string;
  cameraOwnerId: string;
  privacyModeOn: boolean;
  isPlatformAdmin?: boolean;
}

export type AccessDecision = { allow: true } | { allow: false; reason: "no_grant" | "expired" | "revoked" | "privacy_mode" | "role" | "admin_no_feed_access" };

export function authorizeCamera(ctx: AccessContext, action: CameraAction, grants: CameraGrant[], now = new Date()): AccessDecision {
  // Platform admins never get camera feeds by virtue of being admins.
  if (ctx.isPlatformAdmin && ctx.userId !== ctx.cameraOwnerId && !grants.some((g) => g.userId === ctx.userId && g.cameraId === ctx.cameraId)) {
    return { allow: false, reason: "admin_no_feed_access" };
  }
  let role: CameraRole | null = null;
  if (ctx.userId === ctx.cameraOwnerId) role = "owner";
  else {
    const g = grants.find((x) => x.userId === ctx.userId && x.cameraId === ctx.cameraId);
    if (!g) return { allow: false, reason: "no_grant" };
    if (g.revokedAt) return { allow: false, reason: "revoked" };
    if (g.validFrom && Date.parse(g.validFrom) > now.getTime()) return { allow: false, reason: "expired" };
    if (g.validUntil && Date.parse(g.validUntil) <= now.getTime()) return { allow: false, reason: "expired" };
    role = g.role;
  }
  // Privacy mode blocks live + recordings for everyone except owner configuring it.
  if (ctx.privacyModeOn && role !== "owner" && (action === "view_live" || action === "view_recordings" || action === "download")) {
    return { allow: false, reason: "privacy_mode" };
  }
  if (ctx.privacyModeOn && role === "owner" && action === "view_live") return { allow: false, reason: "privacy_mode" };
  return MATRIX[role].includes(action) ? { allow: true } : { allow: false, reason: "role" };
}

/* ------------------------------------------------------------------ */
/* Retention                                                           */
/* ------------------------------------------------------------------ */

export interface RecordingMeta {
  id: string;
  cameraId: string;
  startedAt: string;
  bytes: number;
  kind: "event" | "continuous";
  locked: boolean; // user-pinned clips are never auto-deleted
}

export interface RetentionPolicy {
  maxAgeDays: number;
  maxBytes: number;
  /** Warn when usage crosses this fraction */
  warnAt: number;
}

/** Returns ids to delete: first by age, then oldest-first (continuous before event) until under quota. */
export function planRetention(recs: RecordingMeta[], policy: RetentionPolicy, now = new Date()): { deleteIds: string[]; usedBytes: number; warn: boolean } {
  const cutoff = now.getTime() - policy.maxAgeDays * 86_400_000;
  const del = new Set<string>();
  for (const r of recs) if (!r.locked && Date.parse(r.startedAt) < cutoff) del.add(r.id);
  let used = recs.filter((r) => !del.has(r.id)).reduce((s, r) => s + r.bytes, 0);
  const candidates = recs
    .filter((r) => !r.locked && !del.has(r.id))
    .sort((a, b) => (a.kind === b.kind ? Date.parse(a.startedAt) - Date.parse(b.startedAt) : a.kind === "continuous" ? -1 : 1));
  for (const r of candidates) {
    if (used <= policy.maxBytes) break;
    del.add(r.id);
    used -= r.bytes;
  }
  return { deleteIds: [...del], usedBytes: used, warn: used >= policy.maxBytes * policy.warnAt };
}
