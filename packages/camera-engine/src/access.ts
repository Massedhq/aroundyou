/**
 * Camera access authorization + recording retention. Pure functions so
 * the web API, realtime service and home bridge share identical rules.
 */
export type CameraRole = "owner" | "manager" | "viewer";
export type CameraAction = "view_live" | "view_recordings" | "download" | "talk" | "control" | "configure" | "share" | "delete";

/** What a household/family member may do with a camera shared with them. */
export const SHARE_PERMISSIONS = ["live_view", "recordings", "two_way_audio", "motion_alerts", "download"] as const;
export type SharePermission = (typeof SHARE_PERMISSIONS)[number];
const ACTION_PERMISSION: Partial<Record<CameraAction, SharePermission>> = {
  view_live: "live_view", view_recordings: "recordings", download: "download", talk: "two_way_audio",
};

const MATRIX: Record<CameraRole, CameraAction[]> = {
  owner: ["view_live", "view_recordings", "download", "talk", "control", "configure", "share", "delete"],
  manager: ["view_live", "view_recordings", "download", "talk", "control", "configure"],
  viewer: ["view_live", "view_recordings", "download", "talk"],
};

export interface CameraGrant {
  userId: string;
  cameraId: string;
  role: CameraRole;
  /** Optional time window, e.g. a house-sitter's access */
  validFrom?: string | null;
  validUntil?: string | null;
  revokedAt?: string | null;
  /** Granular permissions. Undefined = role defaults (legacy grants). */
  permissions?: readonly string[];
}

export interface AccessContext {
  userId: string;
  cameraId: string;
  cameraOwnerId: string;
  privacyModeOn: boolean;
  isPlatformAdmin?: boolean;
  /** Owner pressed "Pause all shared camera access". */
  ownerSharingPaused?: boolean;
}

export type AccessDecision = { allow: true } | { allow: false; reason: "no_grant" | "expired" | "revoked" | "privacy_mode" | "role" | "admin_no_feed_access" | "sharing_paused" | "permission" };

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
    if (ctx.ownerSharingPaused) return { allow: false, reason: "sharing_paused" };
    role = g.role;
    const needed = ACTION_PERMISSION[action];
    if (needed && g.permissions && !g.permissions.includes(needed)) return { allow: false, reason: "permission" };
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
