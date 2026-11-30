import type { CameraCapability, ConnectionMethod, IntegrationStatus } from "@around-you/shared-types";

/**
 * Compatibility registry. This is the single source of truth for what
 * the app claims about each brand. Statuses are deliberately conservative:
 *   supported            – implemented AND validated on real hardware (none yet)
 *   implemented_untested – adapter code exists; awaits hardware/credentials
 *   via_standard         – works only if the specific model exposes ONVIF/RTSP
 *   pending_partnership  – no authorized third-party method; we do not reverse-engineer
 *
 * Research date: 2026-11-30. Re-verify against vendor docs before release.
 */
export interface BrandEntry {
  id: string;
  name: string;
  status: IntegrationStatus;
  methods: ConnectionMethod[];
  /** Capabilities potentially available through the authorized method(s). Per-camera profile still decides. */
  potentialCapabilities: CameraCapability[];
  requirements: string[];
  notes: string;
  docsUrl?: string;
}

const STD: CameraCapability[] = ["live_view", "snapshot", "continuous_recording", "event_recording", "playback", "download", "motion_events"];

export const BRANDS: BrandEntry[] = [
  {
    id: "arlo",
    name: "Arlo",
    status: "pending_partnership",
    methods: ["partner_platform"],
    potentialCapabilities: [],
    requirements: ["Arlo partnership / authorized API access (not publicly available)"],
    notes:
      "Arlo does not publish a public third-party camera API and does not officially expose RTSP/ONVIF. " +
      "Authorized integrations today run through Arlo's own partners (e.g. SmartThings, Google Home, Alexa, IFTTT). " +
      "Around You will not use reverse-engineered cloud APIs or collect Arlo passwords. Until a partnership exists, " +
      "use the Arlo app for live view; Arlo SmartHub/base stations with local storage can record to microSD/USB without a cloud plan " +
      "(verify per model). Action item: apply to Arlo's partner program.",
    docsUrl: "https://www.arlo.com/en-us/partners/",
  },
  {
    id: "ring",
    name: "Ring",
    status: "pending_partnership",
    methods: ["official_oauth"],
    potentialCapabilities: ["live_view", "motion_events", "person_detection", "doorbell_events", "playback", "snapshot"],
    requirements: [
      "Around You registered and certified in the Ring Developer Portal (Ring Appstore)",
      "Customer has a compatible Ring subscription (Ring requirement)",
      "End-to-end-encrypted Ring devices are not available to partner apps",
    ],
    notes:
      "Ring launched the Ring Partner API and Ring Appstore in 2026 (OAuth 2.0 account linking, WebRTC/WHEP live view, event webhooks). " +
      "An official path now exists, but it requires Around You to be approved and certified as a Ring Appstore developer. " +
      "Adapter is a typed scaffold only; endpoints will be implemented from the developer docs after approval.",
    docsUrl: "https://developer.amazon.com/docs/ring/get-started.html",
  },
  {
    id: "nest",
    name: "Google Nest",
    status: "implemented_untested",
    methods: ["official_oauth"],
    potentialCapabilities: ["live_view", "motion_events", "person_detection", "doorbell_events", "snapshot"],
    requirements: [
      "Google Device Access project (one-time registration fee charged by Google)",
      "Google Cloud project with OAuth client + Pub/Sub for events",
    ],
    notes:
      "Official Smart Device Management (SDM) API. Newer cameras stream via WebRTC; sessions last 5 minutes and must be extended. " +
      "No recording/playback API — event clips stay with Nest Aware.",
    docsUrl: "https://developers.google.com/nest/device-access",
  },
  {
    id: "blink",
    name: "Blink",
    status: "pending_partnership",
    methods: ["partner_platform"],
    potentialCapabilities: [],
    requirements: ["No public third-party API"],
    notes: "Blink (Amazon) has no public API. Sync Module 2 supports local USB clip storage in the Blink app.",
  },
  {
    id: "wyze",
    name: "Wyze",
    status: "via_standard",
    methods: ["rtsp"],
    potentialCapabilities: ["live_view", "snapshot", "continuous_recording", "event_recording", "playback"],
    requirements: ["Only models/firmware where Wyze officially offers RTSP; verify per model"],
    notes: "Wyze has offered official RTSP firmware for select models only. Otherwise pending partnership.",
  },
  {
    id: "eufy",
    name: "Eufy",
    status: "via_standard",
    methods: ["rtsp"],
    potentialCapabilities: STD,
    requirements: ["RTSP/NAS streaming enabled in the Eufy app (select models only)"],
    notes: "Several Eufy cameras expose an RTSP option for NAS recording in the official app.",
  },
  {
    id: "reolink",
    name: "Reolink",
    status: "via_standard",
    methods: ["onvif", "rtsp", "nvr", "local_discovery"],
    potentialCapabilities: [...STD, "ptz", "two_way_audio", "person_detection", "vehicle_detection", "sd_card_storage"],
    requirements: ["Enable RTSP/ONVIF in camera network settings (battery models often lack it)"],
    notes: "Most wired Reolink cameras and NVRs support RTSP and ONVIF natively.",
  },
  {
    id: "tapo",
    name: "TP-Link Tapo",
    status: "via_standard",
    methods: ["onvif", "rtsp"],
    potentialCapabilities: [...STD, "ptz", "sd_card_storage"],
    requirements: ["Create a 'Camera Account' in the Tapo app (advanced settings)"],
    notes: "Many Tapo C-series cameras support RTSP and ONVIF after creating a camera account.",
  },
  ...(["lorex", "hikvision", "dahua", "amcrest", "foscam"] as const).map(
    (id): BrandEntry => ({
      id,
      name: { lorex: "Lorex", hikvision: "Hikvision", dahua: "Dahua", amcrest: "Amcrest", foscam: "Foscam" }[id],
      status: "via_standard",
      methods: ["onvif", "rtsp", "nvr", "manual_ip"],
      potentialCapabilities: [...STD, "ptz", "two_way_audio", "sd_card_storage"],
      requirements: ["ONVIF/RTSP enabled on the camera or NVR", "Camera reachable from a Home Bridge on the same LAN"],
      notes: "IP cameras and NVRs from this brand commonly support ONVIF Profile S and RTSP. Some cloud-only models do not.",
    }),
  ),
  {
    id: "generic_onvif",
    name: "Other ONVIF / RTSP camera",
    status: "via_standard",
    methods: ["onvif", "rtsp", "manual_ip", "local_discovery"],
    potentialCapabilities: [...STD, "ptz"],
    requirements: ["ONVIF Profile S or a known RTSP URL"],
    notes: "Any standards-compliant camera on your network via the Home Bridge.",
  },
];

export function findBrand(id: string): BrandEntry | undefined {
  return BRANDS.find((b) => b.id === id);
}

export function searchBrands(q: string): BrandEntry[] {
  const s = q.trim().toLowerCase();
  if (!s) return BRANDS;
  return BRANDS.filter((b) => b.name.toLowerCase().includes(s) || b.id.includes(s));
}

export function statusLabel(s: IntegrationStatus): string {
  return {
    supported: "Supported",
    implemented_untested: "Available after setup — not yet hardware-verified",
    via_standard: "Works if your model supports ONVIF/RTSP",
    pending_partnership: "Not available — pending manufacturer partnership",
    unavailable: "Unavailable",
  }[s];
}
