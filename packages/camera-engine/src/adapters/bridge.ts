import type { CameraCapability } from "@around-you/shared-types";
import { profile, type CameraAdapter, type CapabilityProfile, type LiveSession } from "../adapter";

/**
 * ONVIF / RTSP cameras are always reached through the user's Home Bridge.
 * The cloud never connects to camera ports directly; the bridge keeps an
 * outbound connection and the camera-gateway relays WebRTC/HLS.
 */
export interface BridgeCameraRecord {
  cameraId: string;
  bridgeId: string;
  /** Capabilities the bridge verified (e.g. ONVIF GetServiceCapabilities, PTZ profile present). */
  verifiedCapabilities: CameraCapability[];
  hasAudio: boolean;
}

export interface BridgeTransport {
  request<T>(bridgeId: string, action: string, payload: unknown): Promise<T>;
}

export class BridgeCameraAdapter implements CameraAdapter {
  readonly brandId = "generic_onvif";
  readonly method = "home_bridge" as const;

  constructor(private rec: BridgeCameraRecord, private transport: BridgeTransport) {}

  async getProfile(): Promise<CapabilityProfile> {
    return profile(this.rec.verifiedCapabilities, ["webrtc", "hls"]);
  }

  async startLive({ offerSdp }: { offerSdp?: string }): Promise<LiveSession> {
    return this.transport.request<LiveSession>(this.rec.bridgeId, "live.start", { cameraId: this.rec.cameraId, offerSdp });
  }

  async stopLive(sessionId: string) {
    await this.transport.request(this.rec.bridgeId, "live.stop", { cameraId: this.rec.cameraId, sessionId });
  }

  async snapshot(): Promise<Uint8Array> {
    const b64 = await this.transport.request<string>(this.rec.bridgeId, "snapshot", { cameraId: this.rec.cameraId });
    return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  }

  async ptz(cmd: { pan?: number; tilt?: number; zoom?: number }) {
    if (!this.rec.verifiedCapabilities.includes("ptz")) throw new Error("PTZ not supported by this camera");
    await this.transport.request(this.rec.bridgeId, "ptz.move", { cameraId: this.rec.cameraId, ...cmd });
  }
}
