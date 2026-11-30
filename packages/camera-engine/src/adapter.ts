import type { CameraCapability, ConnectionMethod } from "@around-you/shared-types";

/**
 * Every camera integration implements CameraAdapter. The UI never asks
 * "is this a Reolink?" — it asks the profile which capabilities exist.
 */
export interface CapabilityProfile {
  capabilities: ReadonlySet<CameraCapability>;
  stream: { protocols: Array<"webrtc" | "rtsp" | "hls" | "whep">; maxResolution?: { width: number; height: number } };
  /** Live sessions that expire (e.g. Nest 5-minute WebRTC). */
  sessionTtlSec?: number;
}

export function profile(caps: CameraCapability[], protocols: CapabilityProfile["stream"]["protocols"], extra: Partial<CapabilityProfile> = {}): CapabilityProfile {
  return { capabilities: new Set(caps), stream: { protocols }, ...extra };
}

export const has = (p: CapabilityProfile, c: CameraCapability) => p.capabilities.has(c);

/** Controls shown in the live view. Only those the profile supports. */
export function visibleControls(p: CapabilityProfile): CameraCapability[] {
  const order: CameraCapability[] = [
    "two_way_audio", "snapshot", "ptz", "night_vision_control", "privacy_mode", "playback", "download", "detection_zones",
  ];
  return order.filter((c) => p.capabilities.has(c));
}

export interface DiscoveredDevice {
  method: ConnectionMethod;
  address: string;
  port?: number;
  manufacturer?: string;
  model?: string;
  serial?: string;
  xaddrs?: string[];
  scopes?: string[];
}

export interface LiveSession {
  protocol: "webrtc" | "whep" | "rtsp" | "hls";
  /** For WebRTC: SDP answer. For HLS/WHEP: URL served by camera-gateway (never a raw camera URL). */
  payload: string;
  expiresAt: string | null;
}

export interface CameraEvent {
  kind: "motion" | "person" | "vehicle" | "animal" | "package" | "doorbell" | "offline" | "online";
  at: string;
  snapshotRef?: string;
  zone?: string;
}

export interface CameraAdapter {
  readonly brandId: string;
  readonly method: ConnectionMethod;
  getProfile(): Promise<CapabilityProfile>;
  startLive(opts: { offerSdp?: string }): Promise<LiveSession>;
  stopLive?(sessionId: string): Promise<void>;
  snapshot?(): Promise<Uint8Array>;
  ptz?(cmd: { pan?: number; tilt?: number; zoom?: number }): Promise<void>;
  setPrivacyMode?(on: boolean): Promise<void>;
}

export class UnsupportedCapabilityError extends Error {
  constructor(public capability: CameraCapability) {
    super(`Camera does not support ${capability}`);
  }
}

/** Guard to call before any control action — server side too. */
export function requireCapability(p: CapabilityProfile, c: CameraCapability) {
  if (!p.capabilities.has(c)) throw new UnsupportedCapabilityError(c);
}
