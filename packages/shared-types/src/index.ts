import { z } from "zod";

/* ------------------------------------------------------------------ */
/* Brand                                                               */
/* ------------------------------------------------------------------ */

export const BRAND = {
  name: "Around You",
  wordmark: "around you.",
  tagline: "Everything that matters. All around you.",
  colors: {
    midnight: "#101820",
    lime: "#D8F46A",
    pearl: "#F6F7F4",
    slate: "#87939F",
  },
} as const;

/* ------------------------------------------------------------------ */
/* Primitives                                                          */
/* ------------------------------------------------------------------ */

export const uuid = z.string().uuid();
export const isoDate = z.string().datetime({ offset: true });

export const latLng = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export type LatLng = z.infer<typeof latLng>;

/* ------------------------------------------------------------------ */
/* Auth                                                                */
/* ------------------------------------------------------------------ */

export const password = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(128)
  .regex(/[A-Za-z]/, "Include a letter")
  .regex(/[0-9]/, "Include a number");

export const registerInput = z.object({
  email: z.string().email().max(254).transform((e) => e.trim().toLowerCase()),
  password,
  displayName: z.string().trim().min(1).max(60),
  acceptedTermsVersion: z.string().min(1),
  /** Users self-attest they are 13+; under-13 accounts require a guardian flow. */
  ageAttestation: z.enum(["13_or_older", "guardian_managed"]),
});
export type RegisterInput = z.infer<typeof registerInput>;

export const loginInput = z.object({
  email: z.string().email().transform((e) => e.trim().toLowerCase()),
  password: z.string().min(1).max(128),
  mfaCode: z.string().regex(/^\d{6}$/).optional(),
  deviceName: z.string().max(80).optional(),
  platform: z.enum(["ios", "android", "web"]).default("web"),
});
export type LoginInput = z.infer<typeof loginInput>;

/* ------------------------------------------------------------------ */
/* Circles & sharing                                                   */
/* ------------------------------------------------------------------ */

export const circleKind = z.enum(["family", "friends"]);
export const circleRole = z.enum(["owner", "admin", "member", "guardian", "dependent"]);
export type CircleRole = z.infer<typeof circleRole>;

export const createCircleInput = z.object({
  name: z.string().trim().min(1).max(50),
  kind: circleKind,
});

export const sharingPrecision = z.enum(["precise", "approximate", "paused"]);
export type SharingPrecision = z.infer<typeof sharingPrecision>;

export const sharingSettingsInput = z.object({
  circleId: uuid,
  precision: sharingPrecision,
  shareSpeed: z.boolean(),
  shareBattery: z.boolean(),
  /** null = no expiry */
  expiresAt: isoDate.nullable(),
});

/* ------------------------------------------------------------------ */
/* Location                                                            */
/* ------------------------------------------------------------------ */

export const motionState = z.enum(["stationary", "walking", "running", "cycling", "driving", "unknown"]);
export type MotionState = z.infer<typeof motionState>;

export const locationSample = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  /** horizontal accuracy, meters */
  accuracy: z.number().nonnegative().max(100_000),
  /** device-reported speed m/s; null when not provided or negative (iOS reports -1) */
  speed: z.number().nullable(),
  heading: z.number().min(0).max(360).nullable(),
  altitude: z.number().nullable(),
  recordedAt: isoDate,
  battery: z.number().min(0).max(1).nullable(),
  isCharging: z.boolean().nullable(),
  motion: motionState.default("unknown"),
});
export type LocationSample = z.infer<typeof locationSample>;

export const locationBatchInput = z.object({
  deviceId: uuid,
  samples: z.array(locationSample).min(1).max(500),
});

export const locationFreshness = z.enum(["live", "delayed", "inaccurate", "unavailable"]);
export type LocationFreshness = z.infer<typeof locationFreshness>;

export const geofenceInput = z.object({
  circleId: uuid,
  name: z.string().trim().min(1).max(60),
  center: latLng,
  radiusMeters: z.number().min(50).max(50_000),
  notifyOnArrive: z.boolean(),
  notifyOnLeave: z.boolean(),
});

/* ------------------------------------------------------------------ */
/* Road reports                                                        */
/* ------------------------------------------------------------------ */

export const roadReportType = z.enum([
  "police",
  "accident",
  "construction",
  "congestion",
  "road_closed",
  "object_on_road",
  "flooding",
  "hazard",
  "disabled_vehicle",
  "weather_hazard",
]);
export type RoadReportType = z.infer<typeof roadReportType>;

export const roadReportInput = z.object({
  type: roadReportType,
  location: latLng,
  heading: z.number().min(0).max(360).nullable().optional(),
  note: z.string().trim().max(140).optional(),
  /** Reporter speed at time of report, used to gate free-text while driving. */
  reporterSpeedMps: z.number().nonnegative().nullable().optional(),
});
export type RoadReportInput = z.infer<typeof roadReportInput>;

export const roadReportVote = z.object({
  reportId: uuid,
  vote: z.enum(["still_there", "not_there"]),
});

/* ------------------------------------------------------------------ */
/* Navigation                                                          */
/* ------------------------------------------------------------------ */

export const routeRequestInput = z.object({
  origin: latLng,
  destination: latLng,
  waypoints: z.array(latLng).max(10).default([]),
  costing: z.enum(["auto", "pedestrian", "bicycle"]).default("auto"),
  avoidTolls: z.boolean().default(false),
  avoidHighways: z.boolean().default(false),
  alternates: z.number().int().min(0).max(3).default(2),
});
export type RouteRequestInput = z.infer<typeof routeRequestInput>;

/* ------------------------------------------------------------------ */
/* Cameras                                                             */
/* ------------------------------------------------------------------ */

export const cameraCapability = z.enum([
  "live_view",
  "two_way_audio",
  "motion_events",
  "person_detection",
  "vehicle_detection",
  "animal_detection",
  "package_detection",
  "doorbell_events",
  "event_recording",
  "continuous_recording",
  "playback",
  "download",
  "snapshot",
  "night_vision_control",
  "ptz",
  "battery_status",
  "privacy_mode",
  "detection_zones",
  "sd_card_storage",
]);
export type CameraCapability = z.infer<typeof cameraCapability>;

export const connectionMethod = z.enum([
  "official_oauth",
  "official_sdk",
  "onvif",
  "rtsp",
  "local_discovery",
  "manual_ip",
  "nvr",
  "home_bridge",
  "partner_platform",
]);
export type ConnectionMethod = z.infer<typeof connectionMethod>;

/** Honest status vocabulary for the compatibility registry. */
export const integrationStatus = z.enum([
  "supported",            // implemented + tested against real hardware
  "implemented_untested", // code exists, not validated on hardware
  "via_standard",         // works only when device exposes ONVIF/RTSP
  "pending_partnership",  // no authorized third-party method exists
  "unavailable",
]);
export type IntegrationStatus = z.infer<typeof integrationStatus>;

export const addCameraManualInput = z.object({
  propertyId: uuid,
  name: z.string().trim().min(1).max(60),
  room: z.string().trim().max(40).optional(),
  method: z.enum(["rtsp", "onvif", "manual_ip"]),
  host: z
    .string()
    .trim()
    .regex(/^(\d{1,3}\.){3}\d{1,3}$|^[a-zA-Z0-9.-]+$/, "Enter an IP address or local hostname"),
  port: z.number().int().min(1).max(65535).optional(),
  path: z.string().max(200).optional(),
  username: z.string().max(100).optional(),
  password: z.string().max(200).optional(),
  homeBridgeId: uuid,
});

/* ------------------------------------------------------------------ */
/* Safety                                                              */
/* ------------------------------------------------------------------ */

export const sosTrigger = z.enum(["manual_button", "crash_detection", "missed_check_in", "trip_overdue"]);
export const sosInput = z.object({
  trigger: sosTrigger,
  location: latLng.nullable(),
  accuracy: z.number().nullable(),
  message: z.string().max(280).optional(),
});

export const emergencyContactInput = z.object({
  name: z.string().trim().min(1).max(80),
  phone: z.string().trim().regex(/^\+?[0-9 ()-]{7,20}$/),
  email: z.string().email().optional(),
  relationship: z.string().max(40).optional(),
  /** Linked Around You user, if the contact has an account */
  linkedUserId: uuid.optional(),
});

/* ------------------------------------------------------------------ */
/* Notifications                                                       */
/* ------------------------------------------------------------------ */

export const notificationType = z.enum([
  "arrival",
  "departure",
  "speed_alert",
  "sos",
  "low_battery",
  "camera_motion",
  "doorbell",
  "package",
  "camera_offline",
  "traffic_report",
  "road_hazard",
  "circle_invite",
  "device_request",
  "security_alert",
  "check_in_missed",
  "storage_warning",
]);
export type NotificationType = z.infer<typeof notificationType>;

export const notificationPriority = z.enum(["critical", "high", "normal", "low"]);
export type NotificationPriority = z.infer<typeof notificationPriority>;

/* ------------------------------------------------------------------ */
/* API envelope                                                        */
/* ------------------------------------------------------------------ */

export type ApiOk<T> = { ok: true; data: T };
export type ApiErr = { ok: false; error: { code: string; message: string; details?: unknown } };
export type ApiResult<T> = ApiOk<T> | ApiErr;
