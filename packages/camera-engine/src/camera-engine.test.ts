import { describe, expect, it } from "vitest";
import {
  BRANDS, authorizeCamera, buildProbe, buildRtspUrl, findBrand, isPrivateLanHost, mergeDiscoveries,
  nestProfileFromTraits, parseProbeMatch, planRetention, profile, redactUrl, requireCapability,
  UnsupportedCapabilityError, visibleControls, NestAdapter, BridgeCameraAdapter, RingAdapter,
} from "./index";

describe("compatibility registry", () => {
  it("never marks an integration 'supported' without hardware validation", () => {
    expect(BRANDS.filter((b) => b.status === "supported")).toEqual([]);
  });
  it("marks Arlo as pending partnership with no capabilities claimed", () => {
    const arlo = findBrand("arlo")!;
    expect(arlo.status).toBe("pending_partnership");
    expect(arlo.potentialCapabilities).toEqual([]);
  });
  it("covers every target brand", () => {
    for (const id of ["arlo", "ring", "nest", "blink", "wyze", "eufy", "reolink", "tapo", "lorex", "hikvision", "dahua", "amcrest", "foscam", "generic_onvif"]) {
      expect(findBrand(id), id).toBeDefined();
    }
  });
});

describe("capability profiles", () => {
  it("only exposes controls the camera supports", () => {
    const p = profile(["live_view", "snapshot"], ["rtsp"]);
    expect(visibleControls(p)).toEqual(["snapshot"]);
    expect(() => requireCapability(p, "two_way_audio")).toThrow(UnsupportedCapabilityError);
  });
  it("live video does not imply audio/recording", () => {
    const p = nestProfileFromTraits({ "sdm.devices.traits.CameraLiveStream": { supportedProtocols: ["WEB_RTC".replace("_", "")] } });
    expect(p.capabilities.has("live_view")).toBe(true);
    expect(p.capabilities.has("two_way_audio")).toBe(false);
    expect(p.capabilities.has("event_recording")).toBe(false);
  });
  it("maps Nest traits", () => {
    const p = nestProfileFromTraits({ "sdm.devices.traits.CameraMotion": {}, "sdm.devices.traits.CameraPerson": {}, "sdm.devices.traits.DoorbellChime": {} });
    expect([...p.capabilities].sort()).toEqual(["doorbell_events", "motion_events", "person_detection"]);
  });
});

describe("adapters", () => {
  it("Nest WebRTC sends SDP offer via SDM executeCommand", async () => {
    let body: any;
    const fake = (async (_url: string, init: RequestInit) => {
      body = JSON.parse(init.body as string);
      return new Response(JSON.stringify({ results: { answerSdp: "v=0 answer", expiresAt: "2026-11-30T15:05:00Z", mediaSessionId: "m1" } }));
    }) as unknown as typeof fetch;
    const a = new NestAdapter({ name: "enterprises/p/devices/d", type: "sdm.devices.types.CAMERA", traits: {} }, async () => "tok", fake);
    const s = await a.startLive({ offerSdp: "v=0 offer" });
    expect(body.command).toBe("sdm.devices.commands.CameraLiveStream.GenerateWebRtcStream");
    expect(s.payload).toBe("v=0 answer");
    await expect(a.startLive({})).rejects.toThrow();
  });
  it("Bridge adapter refuses PTZ when not verified", async () => {
    const a = new BridgeCameraAdapter({ cameraId: "c", bridgeId: "b", verifiedCapabilities: ["live_view"], hasAudio: false }, { request: async () => ({}) as any });
    await expect(a.ptz({ pan: 1 })).rejects.toThrow("PTZ");
  });
  it("Ring adapter does not pretend to connect", async () => {
    await expect(new RingAdapter(false).startLive()).rejects.toThrow("pending");
  });
});

describe("ONVIF discovery", () => {
  it("builds a probe for NetworkVideoTransmitter", () => {
    expect(buildProbe("abc")).toContain("dn:NetworkVideoTransmitter");
    expect(buildProbe("abc")).toContain("uuid:abc");
  });
  it("parses a ProbeMatch", () => {
    const xml = `<s:Envelope><s:Body><d:ProbeMatches><d:ProbeMatch>
      <d:Scopes>onvif://www.onvif.org/type/video_encoder onvif://www.onvif.org/mfr/Reolink onvif://www.onvif.org/hardware/RLC-810A</d:Scopes>
      <d:XAddrs>http://192.168.1.40:8000/onvif/device_service</d:XAddrs></d:ProbeMatch></d:ProbeMatches></s:Body></s:Envelope>`;
    const d = parseProbeMatch(xml, "192.168.1.40")!;
    expect(d.manufacturer).toBe("Reolink");
    expect(d.model).toBe("RLC-810A");
    expect(d.port).toBe(8000);
    expect(mergeDiscoveries([d, d])).toHaveLength(1);
  });
  it("ignores non-matches", () => {
    expect(parseProbeMatch("<Hello/>", "1.2.3.4")).toBeNull();
  });
});

describe("RTSP safety", () => {
  it("builds and redacts URLs", () => {
    const u = buildRtspUrl({ host: "192.168.1.40", path: "stream1", username: "cam", password: "p@ss:w" });
    expect(u).toBe("rtsp://cam:p%40ss%3Aw@192.168.1.40:554/stream1");
    expect(redactUrl(u)).toBe("rtsp://***:***@192.168.1.40:554/stream1");
  });
  it("only allows private LAN hosts", () => {
    expect(isPrivateLanHost("192.168.1.40")).toBe(true);
    expect(isPrivateLanHost("10.0.0.5")).toBe(true);
    expect(isPrivateLanHost("172.20.1.1")).toBe(true);
    expect(isPrivateLanHost("8.8.8.8")).toBe(false);
    expect(isPrivateLanHost("169.254.169.254")).toBe(false);
    expect(isPrivateLanHost("192.168.1.999")).toBe(false);
    expect(isPrivateLanHost("frontdoor.local")).toBe(true);
    expect(isPrivateLanHost("evil.example.com")).toBe(false);
  });
});

describe("camera access authorization", () => {
  const base = { cameraId: "c1", cameraOwnerId: "owner", privacyModeOn: false };
  it("owner can do everything", () => {
    expect(authorizeCamera({ ...base, userId: "owner" }, "delete", [])).toEqual({ allow: true });
  });
  it("stranger is denied", () => {
    expect(authorizeCamera({ ...base, userId: "x" }, "view_live", [])).toEqual({ allow: false, reason: "no_grant" });
  });
  it("viewer cannot control or download", () => {
    const g = [{ userId: "v", cameraId: "c1", role: "viewer" as const }];
    expect(authorizeCamera({ ...base, userId: "v" }, "view_live", g)).toEqual({ allow: true });
    expect(authorizeCamera({ ...base, userId: "v" }, "control", g).allow).toBe(false);
    expect(authorizeCamera({ ...base, userId: "v" }, "configure", g).allow).toBe(false);
  });
  it("expired and revoked grants are denied", () => {
    expect(authorizeCamera({ ...base, userId: "v" }, "view_live", [{ userId: "v", cameraId: "c1", role: "viewer", validUntil: "2020-01-01T00:00:00Z" }])).toEqual({ allow: false, reason: "expired" });
    expect(authorizeCamera({ ...base, userId: "v" }, "view_live", [{ userId: "v", cameraId: "c1", role: "viewer", revokedAt: "2026-01-01T00:00:00Z" }])).toEqual({ allow: false, reason: "revoked" });
  });
  it("privacy mode blocks shared viewers and live view", () => {
    const g = [{ userId: "m", cameraId: "c1", role: "manager" as const }];
    expect(authorizeCamera({ ...base, privacyModeOn: true, userId: "m" }, "view_live", g)).toEqual({ allow: false, reason: "privacy_mode" });
    expect(authorizeCamera({ ...base, privacyModeOn: true, userId: "owner" }, "configure", [])).toEqual({ allow: true });
  });
  it("granular household permissions are enforced", () => {
    const g = [{ userId: "sis", cameraId: "c1", role: "viewer" as const, permissions: ["live_view", "motion_alerts"] }];
    expect(authorizeCamera({ ...base, userId: "sis" }, "view_live", g)).toEqual({ allow: true });
    expect(authorizeCamera({ ...base, userId: "sis" }, "view_recordings", g)).toEqual({ allow: false, reason: "permission" });
    expect(authorizeCamera({ ...base, userId: "sis" }, "talk", g)).toEqual({ allow: false, reason: "permission" });
    expect(authorizeCamera({ ...base, userId: "sis" }, "download", g)).toEqual({ allow: false, reason: "permission" });
  });
  it("owner's pause-all blocks every grantee but not the owner", () => {
    const g = [{ userId: "sis", cameraId: "c1", role: "manager" as const }];
    expect(authorizeCamera({ ...base, ownerSharingPaused: true, userId: "sis" }, "view_live", g)).toEqual({ allow: false, reason: "sharing_paused" });
    expect(authorizeCamera({ ...base, ownerSharingPaused: true, userId: "owner" }, "view_live", [])).toEqual({ allow: true });
  });
  it("platform admins get no feed access", () => {
    expect(authorizeCamera({ ...base, userId: "admin", isPlatformAdmin: true }, "view_live", [])).toEqual({ allow: false, reason: "admin_no_feed_access" });
  });
});

describe("recording retention", () => {
  const now = new Date("2026-11-30T00:00:00Z");
  const r = (id: string, day: number, bytes: number, kind: "event" | "continuous" = "event", locked = false) => ({ id, cameraId: "c", startedAt: new Date(now.getTime() - day * 86_400_000).toISOString(), bytes, kind, locked });
  it("deletes by age but keeps locked clips", () => {
    const res = planRetention([r("old", 40, 10), r("pinned", 40, 10, "event", true), r("new", 1, 10)], { maxAgeDays: 30, maxBytes: 1000, warnAt: 0.9 }, now);
    expect(res.deleteIds).toEqual(["old"]);
  });
  it("enforces quota, continuous first", () => {
    const res = planRetention([r("e1", 5, 50), r("c1", 3, 50, "continuous"), r("e2", 1, 50)], { maxAgeDays: 30, maxBytes: 100, warnAt: 0.9 }, now);
    expect(res.deleteIds).toEqual(["c1"]);
    expect(res.warn).toBe(true);
  });
});
