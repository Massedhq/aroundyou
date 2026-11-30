import { sql } from "drizzle-orm";
import {
  bigint, boolean, customType, doublePrecision, index, integer, jsonb, pgEnum, pgTable, primaryKey, real, smallint, text,
  timestamp, uniqueIndex, uuid,
} from "drizzle-orm/pg-core";

/* ------------------------------------------------------------------ */
/* PostGIS geography(Point, 4326)                                      */
/* Stored as geography for meter-accurate distance queries.            */
/* Written as EWKT: SRID=4326;POINT(lng lat)                           */
/* ------------------------------------------------------------------ */
export const geoPoint = customType<{ data: { lat: number; lng: number }; driverData: string }>({
  dataType: () => "geography(Point,4326)",
  toDriver: (p) => `SRID=4326;POINT(${p.lng} ${p.lat})`,
  fromDriver: (v) => {
    // Neon returns hex EWKB for geography; app queries select ST_Y/ST_X explicitly.
    // This fallback parses WKT if a query used ST_AsText.
    const m = String(v).match(/POINT\(([-\d.]+) ([-\d.]+)\)/);
    return m ? { lng: Number(m[1]), lat: Number(m[2]) } : { lat: NaN, lng: NaN };
  },
});

const id = () => uuid("id").primaryKey().defaultRandom();
const created = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updated = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();
const ts = (name: string) => timestamp(name, { withTimezone: true });

/* ---------------- Enums ---------------- */
export const platformEnum = pgEnum("platform", ["ios", "android", "web"]);
export const circleKindEnum = pgEnum("circle_kind", ["family", "friends"]);
export const circleRoleEnum = pgEnum("circle_role", ["owner", "admin", "member", "guardian", "dependent"]);
export const membershipStatusEnum = pgEnum("membership_status", ["active", "invited", "removed", "left"]);
export const precisionEnum = pgEnum("sharing_precision", ["precise", "approximate", "paused"]);
export const motionEnum = pgEnum("motion_state", ["stationary", "walking", "running", "cycling", "driving", "unknown"]);
export const reportTypeEnum = pgEnum("road_report_type", [
  "police", "accident", "construction", "congestion", "road_closed", "object_on_road", "flooding", "hazard", "disabled_vehicle", "weather_hazard",
]);
export const reportStatusEnum = pgEnum("road_report_status", ["active", "expired", "removed", "pending_moderation"]);
export const integrationStatusEnum = pgEnum("integration_status", ["supported", "implemented_untested", "via_standard", "pending_partnership", "unavailable"]);
export const cameraRoleEnum = pgEnum("camera_role", ["owner", "manager", "viewer"]);
export const sosStateEnum = pgEnum("sos_state", ["countdown", "active", "cancelled", "resolved"]);
export const notifPriorityEnum = pgEnum("notification_priority", ["critical", "high", "normal", "low"]);

/* ================================================================== */
/* Identity                                                            */
/* ================================================================== */

export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull(),
  emailVerifiedAt: ts("email_verified_at"),
  phone: text("phone"),
  phoneVerifiedAt: ts("phone_verified_at"),
  passwordHash: text("password_hash"),
  mfaTotpSecretEnc: text("mfa_totp_secret_enc"),
  mfaEnabledAt: ts("mfa_enabled_at"),
  mfaLastStep: bigint("mfa_last_step", { mode: "number" }),
  platformRoles: text("platform_roles").array().notNull().default(sql`ARRAY['user']::text[]`),
  ageAttestation: text("age_attestation").notNull().default("13_or_older"),
  status: text("status").notNull().default("active"), // active | suspended | pending_deletion
  failedLogins: integer("failed_logins").notNull().default(0),
  /** "Pause all shared camera access" — owner keeps access; every grantee is blocked while set. */
  cameraSharingPausedAt: ts("camera_sharing_paused_at"),
  lockedUntil: ts("locked_until"),
  createdAt: created(),
  updatedAt: updated(),
  deletedAt: ts("deleted_at"),
}, (t) => [uniqueIndex("users_email_uq").on(sql`lower(${t.email})`)]);

export const userProfiles = pgTable("user_profiles", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  displayName: text("display_name").notNull(),
  avatarUrl: text("avatar_url"),
  countryCode: text("country_code").default("US"),
  timezone: text("timezone").default("America/Chicago"),
  units: text("units").notNull().default("imperial"),
  theme: text("theme").notNull().default("system"),
  textScale: real("text_scale").notNull().default(1),
  dashboardLayout: jsonb("dashboard_layout").$type<string[]>(),
  enabledFeatures: jsonb("enabled_features").$type<{ people: boolean; drive: boolean; cameras: boolean; safety: boolean }>(),
  updatedAt: updated(),
});

export const devices = pgTable("devices", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  platform: platformEnum("platform").notNull(),
  pushToken: text("push_token"),
  appVersion: text("app_version"),
  osVersion: text("os_version"),
  locationPermission: text("location_permission"), // always | when_in_use | denied | unknown
  lastSeenAt: ts("last_seen_at"),
  revokedAt: ts("revoked_at"),
  createdAt: created(),
}, (t) => [index("devices_user_idx").on(t.userId)]);

export const authSessions = pgTable("auth_sessions", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  deviceId: uuid("device_id").references(() => devices.id, { onDelete: "set null" }),
  ipHash: text("ip_hash"),
  userAgent: text("user_agent"),
  mfaPassed: boolean("mfa_passed").notNull().default(false),
  createdAt: created(),
  lastUsedAt: ts("last_used_at"),
  revokedAt: ts("revoked_at"),
}, (t) => [index("sessions_user_idx").on(t.userId)]);

export const refreshTokens = pgTable("refresh_tokens", {
  id: id(),
  sessionId: uuid("session_id").notNull().references(() => authSessions.id, { onDelete: "cascade" }),
  familyId: uuid("family_id").notNull(),
  tokenHash: text("token_hash").notNull(),
  expiresAt: ts("expires_at").notNull(),
  usedAt: ts("used_at"),
  revokedAt: ts("revoked_at"),
  createdAt: created(),
}, (t) => [uniqueIndex("refresh_hash_uq").on(t.tokenHash), index("refresh_family_idx").on(t.familyId)]);

export const verificationTokens = pgTable("verification_tokens", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  purpose: text("purpose").notNull(), // email_verify | password_reset | phone_verify
  tokenHash: text("token_hash").notNull(),
  expiresAt: ts("expires_at").notNull(),
  usedAt: ts("used_at"),
  createdAt: created(),
}, (t) => [uniqueIndex("verif_hash_uq").on(t.tokenHash)]);

/* ================================================================== */
/* Circles & sharing                                                   */
/* ================================================================== */

export const circles = pgTable("circles", {
  id: id(),
  name: text("name").notNull(),
  kind: circleKindEnum("kind").notNull(),
  createdBy: uuid("created_by").notNull().references(() => users.id),
  createdAt: created(),
  deletedAt: ts("deleted_at"),
});

export const circleMemberships = pgTable("circle_memberships", {
  circleId: uuid("circle_id").notNull().references(() => circles.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: circleRoleEnum("role").notNull().default("member"),
  status: membershipStatusEnum("status").notNull().default("active"),
  historyConsent: boolean("history_consent").notNull().default(false),
  joinedAt: created(),
}, (t) => [primaryKey({ columns: [t.circleId, t.userId] }), index("memberships_user_idx").on(t.userId)]);

export const invitations = pgTable("invitations", {
  id: id(),
  circleId: uuid("circle_id").notNull().references(() => circles.id, { onDelete: "cascade" }),
  invitedBy: uuid("invited_by").notNull().references(() => users.id),
  codeHash: text("code_hash").notNull(),
  role: circleRoleEnum("role").notNull().default("member"),
  email: text("email"),
  maxUses: integer("max_uses").notNull().default(1),
  uses: integer("uses").notNull().default(0),
  expiresAt: ts("expires_at").notNull(),
  revokedAt: ts("revoked_at"),
  createdAt: created(),
}, (t) => [uniqueIndex("invite_code_uq").on(t.codeHash)]);

export const sharingPermissions = pgTable("sharing_permissions", {
  circleId: uuid("circle_id").notNull().references(() => circles.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  precision: precisionEnum("precision").notNull().default("paused"), // opt-in: paused until user enables
  shareSpeed: boolean("share_speed").notNull().default(false),
  shareBattery: boolean("share_battery").notNull().default(true),
  expiresAt: ts("expires_at"),
  updatedAt: updated(),
}, (t) => [primaryKey({ columns: [t.circleId, t.userId] })]);

export const userBlocks = pgTable("user_blocks", {
  blockerId: uuid("blocker_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  blockedId: uuid("blocked_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.blockerId, t.blockedId] })]);

/* ================================================================== */
/* Location                                                            */
/* ================================================================== */

/** One row per user: the latest position (UPSERT). Keeps hot reads cheap. */
export const locationUpdates = pgTable("location_updates", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  deviceId: uuid("device_id").references(() => devices.id, { onDelete: "set null" }),
  point: geoPoint("point").notNull(),
  accuracyM: real("accuracy_m").notNull(),
  speedMps: real("speed_mps"),
  speedSource: text("speed_source"),
  heading: real("heading"),
  motion: motionEnum("motion").notNull().default("unknown"),
  battery: real("battery"),
  isCharging: boolean("is_charging"),
  address: text("address"),
  recordedAt: ts("recorded_at").notNull(),
  receivedAt: ts("received_at").notNull().defaultNow(),
}, (t) => [index("loc_updates_point_gix").using("gist", t.point)]);

/** Thinned history (see shouldPersistHistory). Purged by retention job. */
export const locationHistory = pgTable("location_history", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tripId: uuid("trip_id"),
  point: geoPoint("point").notNull(),
  accuracyM: real("accuracy_m").notNull(),
  speedMps: real("speed_mps"),
  heading: real("heading"),
  motion: motionEnum("motion").notNull().default("unknown"),
  recordedAt: ts("recorded_at").notNull(),
}, (t) => [
  index("loc_hist_user_time_idx").on(t.userId, t.recordedAt.desc()),
  index("loc_hist_time_brin").using("brin", t.recordedAt),
]);

export const trips = pgTable("trips", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  startedAt: ts("started_at").notNull(),
  endedAt: ts("ended_at"),
  startPoint: geoPoint("start_point"),
  endPoint: geoPoint("end_point"),
  distanceM: doublePrecision("distance_m").notNull().default(0),
  maxSpeedMps: real("max_speed_mps"),
  avgSpeedMps: real("avg_speed_mps"),
  mode: motionEnum("mode").notNull().default("driving"),
  /** Safety trip monitoring */
  monitoredExpectedArrival: ts("monitored_expected_arrival"),
  monitoredDestination: geoPoint("monitored_destination"),
}, (t) => [index("trips_user_time_idx").on(t.userId, t.startedAt.desc())]);

export const savedPlaces = pgTable("saved_places", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  kind: text("kind").notNull().default("favorite"), // home | work | school | favorite | marker | recent
  point: geoPoint("point").notNull(),
  address: text("address"),
  lastUsedAt: ts("last_used_at"),
  createdAt: created(),
}, (t) => [index("places_user_idx").on(t.userId)]);

export const geofences = pgTable("geofences", {
  id: id(),
  circleId: uuid("circle_id").notNull().references(() => circles.id, { onDelete: "cascade" }),
  createdBy: uuid("created_by").notNull().references(() => users.id),
  name: text("name").notNull(),
  center: geoPoint("center").notNull(),
  radiusM: real("radius_m").notNull(),
  notifyOnArrive: boolean("notify_on_arrive").notNull().default(true),
  notifyOnLeave: boolean("notify_on_leave").notNull().default(true),
  createdAt: created(),
}, (t) => [index("geofences_circle_idx").on(t.circleId), index("geofences_center_gix").using("gist", t.center)]);

export const geofenceStates = pgTable("geofence_states", {
  geofenceId: uuid("geofence_id").notNull().references(() => geofences.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  state: text("state").notNull(), // inside | outside
  updatedAt: updated(),
}, (t) => [primaryKey({ columns: [t.geofenceId, t.userId] })]);

export const geofenceEvents = pgTable("geofence_events", {
  id: id(),
  geofenceId: uuid("geofence_id").notNull().references(() => geofences.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // arrive | leave
  occurredAt: ts("occurred_at").notNull(),
}, (t) => [index("gf_events_fence_time_idx").on(t.geofenceId, t.occurredAt.desc())]);

/* ================================================================== */
/* Safety                                                              */
/* ================================================================== */

export const emergencyContacts = pgTable("emergency_contacts", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  email: text("email"),
  relationship: text("relationship"),
  linkedUserId: uuid("linked_user_id").references(() => users.id, { onDelete: "set null" }),
  sortOrder: smallint("sort_order").notNull().default(0),
  createdAt: created(),
}, (t) => [index("ec_user_idx").on(t.userId)]);

export const sosEvents = pgTable("sos_events", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  trigger: text("trigger").notNull(),
  state: sosStateEnum("state").notNull(),
  point: geoPoint("point"),
  accuracyM: real("accuracy_m"),
  message: text("message"),
  createdAt: created(),
  activatedAt: ts("activated_at"),
  resolvedAt: ts("resolved_at"),
}, (t) => [index("sos_user_time_idx").on(t.userId, t.createdAt.desc())]);

export const safetyCheckIns = pgTable("safety_check_ins", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  label: text("label"),
  dueAt: ts("due_at").notNull(),
  graceMinutes: integer("grace_minutes").notNull().default(10),
  completedAt: ts("completed_at"),
  escalatedAt: ts("escalated_at"),
  createdAt: created(),
}, (t) => [index("checkins_due_idx").on(t.dueAt)]);

/* ================================================================== */
/* Roads                                                               */
/* ================================================================== */

export const roadReports = pgTable("road_reports", {
  id: id(),
  reporterId: uuid("reporter_id").references(() => users.id, { onDelete: "set null" }),
  type: reportTypeEnum("type").notNull(),
  point: geoPoint("point").notNull(),
  heading: real("heading"),
  note: text("note"),
  status: reportStatusEnum("status").notNull().default("active"),
  reporterTrust: real("reporter_trust").notNull().default(0.5),
  confirmations: integer("confirmations").notNull().default(0),
  rejections: integer("rejections").notNull().default(0),
  createdAt: created(),
  expiresAt: ts("expires_at").notNull(),
}, (t) => [
  index("reports_point_gix").using("gist", t.point),
  index("reports_active_idx").on(t.status, t.expiresAt),
]);

export const roadReportConfirmations = pgTable("road_report_confirmations", {
  reportId: uuid("report_id").notNull().references(() => roadReports.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  vote: text("vote").notNull(), // still_there | not_there
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.reportId, t.userId] })]);

export const trafficEvents = pgTable("traffic_events", {
  id: id(),
  sourceId: text("source_id").notNull(),
  externalId: text("external_id").notNull(),
  kind: text("kind").notNull(),
  description: text("description"),
  severity: text("severity"),
  point: geoPoint("point").notNull(),
  startsAt: ts("starts_at"),
  endsAt: ts("ends_at"),
  updatedAt: ts("updated_at").notNull(),
}, (t) => [uniqueIndex("traffic_src_ext_uq").on(t.sourceId, t.externalId), index("traffic_point_gix").using("gist", t.point)]);

export const abuseReports = pgTable("abuse_reports", {
  id: id(),
  reporterId: uuid("reporter_id").references(() => users.id, { onDelete: "set null" }),
  subjectKind: text("subject_kind").notNull(), // user | road_report | circle
  subjectId: text("subject_id").notNull(),
  reason: text("reason").notNull(),
  details: text("details"),
  status: text("status").notNull().default("open"),
  handledBy: uuid("handled_by").references(() => users.id),
  createdAt: created(),
});

/* ================================================================== */
/* Cameras & home                                                      */
/* ================================================================== */

export const properties = pgTable("properties", {
  id: id(),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  address: text("address"),
  point: geoPoint("point"),
  createdAt: created(),
}, (t) => [index("properties_owner_idx").on(t.ownerId)]);

export const cameraManufacturers = pgTable("camera_manufacturers", {
  id: text("id").primaryKey(), // matches camera-engine registry id
  name: text("name").notNull(),
  status: integrationStatusEnum("status").notNull(),
  methods: text("methods").array().notNull(),
  notes: text("notes"),
  docsUrl: text("docs_url"),
  verifiedAt: ts("verified_at"),
});

export const cameraModels = pgTable("camera_models", {
  id: id(),
  manufacturerId: text("manufacturer_id").notNull().references(() => cameraManufacturers.id),
  model: text("model").notNull(),
  status: integrationStatusEnum("status").notNull(),
  notes: text("notes"),
  testedOn: ts("tested_on"),
}, (t) => [uniqueIndex("models_mfr_model_uq").on(t.manufacturerId, t.model)]);

export const homeBridges = pgTable("home_bridges", {
  id: id(),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  propertyId: uuid("property_id").references(() => properties.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  /** SHA-256 of the bridge's long-lived secret; plaintext shown once at pairing */
  secretHash: text("secret_hash").notNull(),
  pairingCodeHash: text("pairing_code_hash"),
  pairingExpiresAt: ts("pairing_expires_at"),
  version: text("version"),
  lastSeenAt: ts("last_seen_at"),
  revokedAt: ts("revoked_at"),
  createdAt: created(),
});

export const storageDevices = pgTable("storage_devices", {
  id: id(),
  bridgeId: uuid("bridge_id").notNull().references(() => homeBridges.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // local_disk | nas | sd_card | nvr | cloud_encrypted
  label: text("label").notNull(),
  capacityBytes: bigint("capacity_bytes", { mode: "number" }),
  usedBytes: bigint("used_bytes", { mode: "number" }),
  retentionDays: integer("retention_days").notNull().default(14),
  maxBytes: bigint("max_bytes", { mode: "number" }),
  updatedAt: updated(),
});

export const cameras = pgTable("cameras", {
  id: id(),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  propertyId: uuid("property_id").references(() => properties.id, { onDelete: "set null" }),
  manufacturerId: text("manufacturer_id").references(() => cameraManufacturers.id),
  modelId: uuid("model_id").references(() => cameraModels.id),
  name: text("name").notNull(),
  room: text("room"),
  privacyMode: boolean("privacy_mode").notNull().default(false),
  /** only_me | circle | selected — drives which grants exist (see camera-service.setCameraSharing) */
  shareMode: text("share_mode").notNull().default("only_me"),
  sharePermissions: text("share_permissions").array().notNull().default(sql`ARRAY['live_view','recordings','motion_alerts']::text[]`),
  shareExpiresAt: ts("share_expires_at"),
  status: text("status").notNull().default("unknown"), // online | offline | unknown
  batteryPct: smallint("battery_pct"),
  lastSeenAt: ts("last_seen_at"),
  createdAt: created(),
}, (t) => [index("cameras_owner_idx").on(t.ownerId)]);

export const cameraCapabilities = pgTable("camera_capabilities", {
  cameraId: uuid("camera_id").notNull().references(() => cameras.id, { onDelete: "cascade" }),
  capability: text("capability").notNull(),
  verifiedAt: ts("verified_at").notNull().defaultNow(),
}, (t) => [primaryKey({ columns: [t.cameraId, t.capability] })]);

export const cameraConnections = pgTable("camera_connections", {
  id: id(),
  cameraId: uuid("camera_id").notNull().references(() => cameras.id, { onDelete: "cascade" }),
  method: text("method").notNull(),
  bridgeId: uuid("bridge_id").references(() => homeBridges.id, { onDelete: "set null" }),
  /** AES-GCM encrypted JSON (RTSP creds / OAuth tokens). Never returned to clients. */
  secretsEnc: text("secrets_enc"),
  externalDeviceId: text("external_device_id"),
  host: text("host"),
  port: integer("port"),
  path: text("path"),
  lastError: text("last_error"),
  updatedAt: updated(),
});

export const cameraAccessPermissions = pgTable("camera_access_permissions", {
  cameraId: uuid("camera_id").notNull().references(() => cameras.id, { onDelete: "cascade" }),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  role: cameraRoleEnum("role").notNull(),
  /** Granular: live_view, recordings, two_way_audio, motion_alerts, download */
  permissions: text("permissions").array().notNull().default(sql`ARRAY['live_view','recordings','motion_alerts']::text[]`),
  grantedBy: uuid("granted_by").notNull().references(() => users.id),
  validFrom: ts("valid_from"),
  validUntil: ts("valid_until"),
  revokedAt: ts("revoked_at"),
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.cameraId, t.userId] })]);

/**
 * A trusted link between two households (e.g. siblings). Created by an
 * invite; once accepted, each side chooses which of ITS OWN cameras to share
 * with the other via per-camera sharing. Revoking removes all grants.
 */
export const householdConnections = pgTable("household_connections", {
  id: id(),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  memberUserId: uuid("member_user_id").references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  city: text("city"),
  inviteEmail: text("invite_email"),
  invitePhone: text("invite_phone"),
  codeHash: text("code_hash"),
  codeExpiresAt: ts("code_expires_at"),
  status: text("status").notNull().default("pending"), // pending | active | revoked
  createdAt: created(),
  acceptedAt: ts("accepted_at"),
}, (t) => [index("household_owner_idx").on(t.ownerId), index("household_member_idx").on(t.memberUserId), uniqueIndex("household_code_uq").on(t.codeHash)]);

export const cameraEvents = pgTable("camera_events", {
  id: id(),
  cameraId: uuid("camera_id").notNull().references(() => cameras.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  zone: text("zone"),
  snapshotRef: text("snapshot_ref"),
  occurredAt: ts("occurred_at").notNull(),
}, (t) => [index("cam_events_cam_time_idx").on(t.cameraId, t.occurredAt.desc())]);

/** Metadata only. Video bytes live on the bridge / NAS / SD / object storage. */
export const recordings = pgTable("recordings", {
  id: id(),
  cameraId: uuid("camera_id").notNull().references(() => cameras.id, { onDelete: "cascade" }),
  storageDeviceId: uuid("storage_device_id").references(() => storageDevices.id, { onDelete: "set null" }),
  eventId: uuid("event_id").references(() => cameraEvents.id, { onDelete: "set null" }),
  kind: text("kind").notNull(), // event | continuous
  startedAt: ts("started_at").notNull(),
  endedAt: ts("ended_at"),
  bytes: bigint("bytes", { mode: "number" }).notNull().default(0),
  storageRef: text("storage_ref").notNull(), // bridge-relative path / object key
  locked: boolean("locked").notNull().default(false),
  deletedAt: ts("deleted_at"),
}, (t) => [index("rec_cam_time_idx").on(t.cameraId, t.startedAt.desc())]);

export const automationRules = pgTable("automation_rules", {
  id: id(),
  ownerId: uuid("owner_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  propertyId: uuid("property_id").references(() => properties.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  trigger: jsonb("trigger").notNull(),
  conditions: jsonb("conditions").notNull().default(sql`'[]'::jsonb`),
  actions: jsonb("actions").notNull(),
  lastFiredAt: ts("last_fired_at"),
  createdAt: created(),
});

/* ================================================================== */
/* Notifications, consent, audit, ops                                  */
/* ================================================================== */

export const notificationPreferences = pgTable("notification_preferences", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  scopeKind: text("scope_kind").notNull().default("global"),
  scopeId: text("scope_id"),
  push: boolean("push").notNull().default(true),
  inApp: boolean("in_app").notNull().default(true),
  vibrate: boolean("vibrate").notNull().default(false),
}, (t) => [uniqueIndex("notif_pref_uq").on(t.userId, t.type, t.scopeKind, sql`coalesce(${t.scopeId}, '')`)]);

export const quietHours = pgTable("quiet_hours", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  enabled: boolean("enabled").notNull().default(false),
  startMinute: smallint("start_minute").notNull().default(1320),
  endMinute: smallint("end_minute").notNull().default(420),
  timezone: text("timezone").notNull().default("America/Chicago"),
});

export const notifications = pgTable("notifications", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  priority: notifPriorityEnum("priority").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  data: jsonb("data"),
  dedupeKey: text("dedupe_key"),
  pushStatus: text("push_status"), // sent | failed | suppressed
  readAt: ts("read_at"),
  createdAt: created(),
}, (t) => [index("notif_user_time_idx").on(t.userId, t.createdAt.desc())]);

export const consentRecords = pgTable("consent_records", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // terms | privacy | location_sharing | background_location | camera_privacy | guardian_consent | history_sharing
  version: text("version").notNull(),
  granted: boolean("granted").notNull(),
  context: jsonb("context"),
  createdAt: created(),
}, (t) => [index("consent_user_idx").on(t.userId, t.kind)]);

/** Append-only. Actor may be null for system actions. */
export const securityAuditLogs = pgTable("security_audit_logs", {
  id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  actorId: uuid("actor_id"),
  actorRole: text("actor_role"),
  action: text("action").notNull(),
  targetKind: text("target_kind"),
  targetId: text("target_id"),
  ipHash: text("ip_hash"),
  metadata: jsonb("metadata"),
  createdAt: created(),
}, (t) => [index("audit_time_brin").using("brin", t.createdAt), index("audit_actor_idx").on(t.actorId)]);

export const dataDeletionRequests = pgTable("data_deletion_requests", {
  id: id(),
  userId: uuid("user_id").notNull(),
  requestedAt: created(),
  scheduledFor: ts("scheduled_for").notNull(), // grace period lets users cancel
  completedAt: ts("completed_at"),
  cancelledAt: ts("cancelled_at"),
});

export const dataExportRequests = pgTable("data_export_requests", {
  id: id(),
  userId: uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("pending"),
  requestedAt: created(),
  completedAt: ts("completed_at"),
});

export const featureFlags = pgTable("feature_flags", {
  key: text("key").primaryKey(),
  enabled: boolean("enabled").notNull().default(false),
  rolloutPct: smallint("rollout_pct").notNull().default(0),
  description: text("description"),
  updatedBy: uuid("updated_by"),
  updatedAt: updated(),
});

export const supportRequests = pgTable("support_requests", {
  id: id(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  status: text("status").notNull().default("open"),
  createdAt: created(),
});
