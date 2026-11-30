import { execFile } from "node:child_process";
import type { CameraCapability } from "@around-you/shared-types";
import { redactUrl } from "@around-you/camera-engine";
import type { CameraConfig } from "./cloud";
import { rtspFor } from "./recorder";
import { probeCamera } from "./onvif-client";

/**
 * Capabilities are only reported after they are actually verified:
 *  - stream decodes with ffprobe  → live_view, snapshot, continuous_recording, playback, download
 *  - ONVIF GetCapabilities        → adds ptz / motion_events / two_way_audio if declared
 * A reachable port alone proves nothing and reports nothing.
 */
export function ffprobeOk(url: string, timeoutSec = 10): Promise<{ ok: boolean; hasAudio: boolean; error?: string }> {
  return new Promise((resolve) => {
    execFile("ffprobe", ["-v", "error", "-rtsp_transport", "tcp", "-show_entries", "stream=codec_type", "-of", "csv=p=0", "-timeout", String(timeoutSec * 1_000_000), url],
      { timeout: (timeoutSec + 5) * 1000 }, (err, stdout) => {
        if (err) return resolve({ ok: false, hasAudio: false, error: redactUrl(String(err.message)).slice(0, 200) });
        const types = stdout.split("\n").map((s) => s.trim());
        resolve({ ok: types.includes("video"), hasAudio: types.includes("audio") });
      });
  });
}

export async function verifyCamera(c: CameraConfig): Promise<{ capabilities: CameraCapability[]; error: string | null }> {
  const url = rtspFor(c);
  if (!url) return { capabilities: [], error: "No host configured" };
  const p = await ffprobeOk(url);
  if (!p.ok) return { capabilities: [], error: p.error ?? "No video stream found" };
  const caps = new Set<CameraCapability>(["live_view", "snapshot", "continuous_recording", "playback", "download"]);
  if (c.method === "onvif" && c.credentials && c.host) {
    try {
      const o = await probeCamera(`http://${c.host}:${c.port ?? 80}/onvif/device_service`, c.credentials.username, c.credentials.password);
      o.capabilities.forEach((x) => caps.add(x));
    } catch { /* ONVIF optional; stream already verified */ }
  }
  return { capabilities: [...caps], error: null };
}
