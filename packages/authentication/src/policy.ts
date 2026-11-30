import type { CircleRole, SharingPrecision } from "@around-you/shared-types";

/**
 * Location-sharing authorization. The ONLY way a viewer sees a member's
 * location is: both are active members of the same circle, the member's
 * own sharing setting for that circle is on and unexpired, and neither
 * has blocked the other. Nobody — including guardians and circle owners —
 * can turn on someone else's sharing.
 */
export interface Membership {
  circleId: string;
  userId: string;
  role: CircleRole;
  status: "active" | "invited" | "removed" | "left";
}
export interface SharingSetting {
  circleId: string;
  userId: string;
  precision: SharingPrecision;
  shareSpeed: boolean;
  shareBattery: boolean;
  expiresAt: string | null;
}

export type LocationView =
  | { visible: false; reason: "not_in_circle" | "sharing_paused" | "sharing_expired" | "blocked" | "self" }
  | { visible: true; precision: "precise" | "approximate"; speed: boolean; battery: boolean };

export function canViewLocation(args: {
  viewerId: string;
  subjectId: string;
  circleId: string;
  memberships: Membership[];
  sharing: SharingSetting | undefined;
  blocked: (a: string, b: string) => boolean;
  now?: Date;
}): LocationView {
  const { viewerId, subjectId, circleId } = args;
  if (viewerId === subjectId) return { visible: false, reason: "self" };
  const active = (u: string) => args.memberships.some((m) => m.circleId === circleId && m.userId === u && m.status === "active");
  if (!active(viewerId) || !active(subjectId)) return { visible: false, reason: "not_in_circle" };
  if (args.blocked(viewerId, subjectId) || args.blocked(subjectId, viewerId)) return { visible: false, reason: "blocked" };
  const s = args.sharing;
  if (!s || s.circleId !== circleId || s.userId !== subjectId || s.precision === "paused") return { visible: false, reason: "sharing_paused" };
  if (s.expiresAt && Date.parse(s.expiresAt) <= (args.now ?? new Date()).getTime()) return { visible: false, reason: "sharing_expired" };
  return { visible: true, precision: s.precision, speed: s.shareSpeed, battery: s.shareBattery };
}

/** Who may change a sharing setting: only the subject. */
export function canEditSharing(actorId: string, subjectId: string): boolean {
  return actorId === subjectId;
}

/* ---------------- Circle management ---------------- */

export type CircleAction = "invite" | "remove_member" | "change_role" | "rename" | "delete_circle" | "create_geofence" | "view_trip_history";

const CIRCLE_MATRIX: Record<CircleRole, CircleAction[]> = {
  owner: ["invite", "remove_member", "change_role", "rename", "delete_circle", "create_geofence", "view_trip_history"],
  admin: ["invite", "remove_member", "rename", "create_geofence", "view_trip_history"],
  guardian: ["invite", "create_geofence", "view_trip_history"],
  member: ["create_geofence"],
  dependent: [],
};

export function canCircle(role: CircleRole | undefined, action: CircleAction, opts: { targetRole?: CircleRole } = {}): boolean {
  if (!role) return false;
  if (!CIRCLE_MATRIX[role].includes(action)) return false;
  if (action === "remove_member" && opts.targetRole === "owner") return false;
  if (action === "remove_member" && role === "admin" && opts.targetRole === "admin") return false;
  return true;
}

/**
 * Trip/location history of another member requires the subject to have
 * opted in to history sharing for that circle (separate consent).
 */
export function canViewHistory(viewerRole: CircleRole | undefined, subjectHistoryConsent: boolean): boolean {
  return !!viewerRole && canCircle(viewerRole, "view_trip_history") && subjectHistoryConsent;
}

/* ---------------- Child privacy ---------------- */

/**
 * Under-13 users (COPPA) may only exist as guardian-managed accounts with
 * a recorded verifiable guardian consent. Dependents always see a
 * persistent "sharing with <circle>" indicator; this is enforced in UI.
 */
export function childAccountAllowed(a: { ageAttestation: "13_or_older" | "guardian_managed"; guardianConsentRecordId: string | null }): boolean {
  return a.ageAttestation === "13_or_older" || !!a.guardianConsentRecordId;
}

/* ---------------- Admin least privilege ---------------- */

export type AdminRole = "admin:support" | "admin:moderator" | "admin:ops" | "admin:super";
export type AdminPermission =
  | "users.read_basic" | "users.suspend" | "reports.moderate" | "flags.write" | "health.read" | "audit.read" | "costs.read" | "cameras.registry_write";

const ADMIN_MATRIX: Record<AdminRole, AdminPermission[]> = {
  "admin:support": ["users.read_basic"],
  "admin:moderator": ["reports.moderate", "users.read_basic"],
  "admin:ops": ["health.read", "costs.read", "flags.write", "cameras.registry_write"],
  "admin:super": ["users.read_basic", "users.suspend", "reports.moderate", "flags.write", "health.read", "audit.read", "costs.read", "cameras.registry_write"],
};

/** Note: there is deliberately NO permission for reading precise location history or camera feeds. */
export function adminCan(roles: string[], p: AdminPermission): boolean {
  return roles.some((r) => (ADMIN_MATRIX as Record<string, AdminPermission[]>)[r]?.includes(p));
}
