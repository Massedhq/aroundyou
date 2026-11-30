import type { CameraCapability } from "@around-you/shared-types";
import { profile, type CameraAdapter, type CapabilityProfile, type LiveSession } from "../adapter";

/**
 * Google Nest via the official Smart Device Management (SDM) API.
 * Requires: Device Access project id, OAuth access token for the user
 * (obtained via Google's OAuth consent — never a Nest password).
 * Status: implemented_untested (needs a Device Access project + device).
 */
const SDM = "https://smartdevicemanagement.googleapis.com/v1";

export interface NestDevice {
  name: string; // enterprises/{project}/devices/{id}
  type: string;
  traits: Record<string, unknown>;
}

const TRAIT_CAPS: Record<string, CameraCapability[]> = {
  "sdm.devices.traits.CameraLiveStream": ["live_view"],
  "sdm.devices.traits.CameraMotion": ["motion_events"],
  "sdm.devices.traits.CameraPerson": ["person_detection"],
  "sdm.devices.traits.DoorbellChime": ["doorbell_events"],
  "sdm.devices.traits.CameraEventImage": ["snapshot"],
};

export function nestProfileFromTraits(traits: Record<string, unknown>): CapabilityProfile {
  const caps = new Set<CameraCapability>();
  for (const [t, c] of Object.entries(TRAIT_CAPS)) if (t in traits) c.forEach((x) => caps.add(x));
  const live = traits["sdm.devices.traits.CameraLiveStream"] as
    | { supportedProtocols?: string[]; maxVideoResolution?: { width: number; height: number } }
    | undefined;
  const protocols = (live?.supportedProtocols ?? []).map((p) => p.toLowerCase()).filter((p): p is "webrtc" | "rtsp" => p === "webrtc" || p === "rtsp");
  const p = profile([...caps], protocols, { sessionTtlSec: 300 });
  if (live?.maxVideoResolution) p.stream.maxResolution = live.maxVideoResolution;
  return p;
}

export async function listNestDevices(projectId: string, accessToken: string, fetchImpl: typeof fetch = fetch): Promise<NestDevice[]> {
  const res = await fetchImpl(`${SDM}/enterprises/${encodeURIComponent(projectId)}/devices`, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) throw new Error(`Nest SDM list failed: ${res.status}`);
  const json = (await res.json()) as { devices?: NestDevice[] };
  return (json.devices ?? []).filter((d) => d.type === "sdm.devices.types.CAMERA" || d.type === "sdm.devices.types.DOORBELL");
}

export class NestAdapter implements CameraAdapter {
  readonly brandId = "nest";
  readonly method = "official_oauth" as const;

  constructor(
    private device: NestDevice,
    private getAccessToken: () => Promise<string>,
    private fetchImpl: typeof fetch = fetch,
  ) {}

  async getProfile() {
    return nestProfileFromTraits(this.device.traits);
  }

  private async exec(command: string, params: Record<string, unknown>) {
    const res = await this.fetchImpl(`${SDM}/${this.device.name}:executeCommand`, {
      method: "POST",
      headers: { authorization: `Bearer ${await this.getAccessToken()}`, "content-type": "application/json" },
      body: JSON.stringify({ command, params }),
    });
    if (!res.ok) throw new Error(`Nest command ${command} failed: ${res.status}`);
    return ((await res.json()) as { results?: Record<string, string> }).results ?? {};
  }

  async startLive({ offerSdp }: { offerSdp?: string }): Promise<LiveSession> {
    if (!offerSdp) throw new Error("Nest WebRTC requires an SDP offer from the client");
    const r = await this.exec("sdm.devices.commands.CameraLiveStream.GenerateWebRtcStream", { offerSdp });
    return { protocol: "webrtc", payload: r.answerSdp ?? "", expiresAt: r.expiresAt ?? null };
  }

  async extend(mediaSessionId: string) {
    return this.exec("sdm.devices.commands.CameraLiveStream.ExtendWebRtcStream", { mediaSessionId });
  }

  async stopLive(mediaSessionId: string) {
    await this.exec("sdm.devices.commands.CameraLiveStream.StopWebRtcStream", { mediaSessionId });
  }
}
