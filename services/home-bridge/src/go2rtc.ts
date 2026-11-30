import { writeFileSync } from "node:fs";
import type { CameraConfig } from "./cloud";
import { rtspFor } from "./recorder";

/**
 * Generates config for go2rtc (MIT-licensed, runs beside the bridge),
 * which converts RTSP to WebRTC. Bound to localhost only — the camera
 * gateway reaches it through the bridge's outbound tunnel, never directly.
 */
export function go2rtcYaml(cams: CameraConfig[]): string {
  const streams = cams.map((c) => ({ id: c.cameraId, url: rtspFor(c) })).filter((s) => s.url);
  return [
    "api:", '  listen: "127.0.0.1:1984"',
    "rtsp:", '  listen: ""',
    "webrtc:", '  listen: ":8555"', "  ice_servers:", "    - urls: [stun:stun.l.google.com:19302]",
    "streams:", ...streams.map((s) => `  "${s.id}": "${s.url!.replace(/"/g, '\\"')}"`),
    "",
  ].join("\n");
}
export const writeGo2rtcConfig = (path: string, cams: CameraConfig[]) => writeFileSync(path, go2rtcYaml(cams), { mode: 0o600 });

/** Exchange an SDP offer with the local go2rtc for a camera. */
export async function localWebrtcAnswer(cameraId: string, offerSdp: string, base = process.env.GO2RTC_URL ?? "http://127.0.0.1:1984", fetchImpl: typeof fetch = fetch) {
  const r = await fetchImpl(`${base}/api/webrtc?src=${encodeURIComponent(cameraId)}`, { method: "POST", headers: { "content-type": "application/sdp" }, body: offerSdp });
  if (!r.ok) throw new Error(`go2rtc returned ${r.status}`);
  return r.text();
}
