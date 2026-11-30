import { execFile } from "node:child_process";
import { redactUrl } from "@around-you/camera-engine";
import type { CameraConfig } from "./cloud";
import { rtspFor } from "./recorder";

/** One JPEG frame, scaled to 640px wide, grabbed on demand. Never stored or uploaded to the cloud. */
export function snapshotArgs(url: string): string[] {
  return ["-hide_banner", "-loglevel", "error", "-rtsp_transport", "tcp", "-i", url, "-frames:v", "1", "-vf", "scale=640:-2", "-q:v", "5", "-f", "image2", "pipe:1"];
}

const cache = new Map<string, { at: number; jpeg: Buffer }>();

export function grabSnapshot(c: CameraConfig, maxAgeMs = 20_000): Promise<Buffer> {
  const hit = cache.get(c.cameraId);
  if (hit && Date.now() - hit.at < maxAgeMs) return Promise.resolve(hit.jpeg);
  const url = rtspFor(c);
  if (!url) return Promise.reject(new Error("No stream configured"));
  return new Promise((resolve, reject) => {
    execFile("ffmpeg", snapshotArgs(url), { encoding: "buffer", timeout: 10_000, maxBuffer: 2_000_000 }, (err, stdout) => {
      if (err || !stdout.length) return reject(new Error(err ? redactUrl(String(err.message)).slice(0, 160) : "Empty frame"));
      cache.set(c.cameraId, { at: Date.now(), jpeg: stdout });
      resolve(stdout);
    });
  });
}
