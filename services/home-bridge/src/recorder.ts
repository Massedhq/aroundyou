import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { buildRtspUrl, planRetention, redactUrl, type RecordingMeta } from "@around-you/camera-engine";
import type { CameraConfig } from "./cloud";

/**
 * Continuous recording with ffmpeg stream-copy (no re-encode → low CPU).
 * Segments are 5-minute MP4s under <dataDir>/recordings/<cameraId>/.
 * Requires ffmpeg on PATH (bundled in the Docker image).
 */
export const SEGMENT_SEC = 300;

export function ffmpegArgs(rtspUrl: string, outDir: string): string[] {
  return [
    "-hide_banner", "-loglevel", "error", "-rtsp_transport", "tcp", "-i", rtspUrl,
    "-map", "0:v", "-map", "0:a?", "-c", "copy",
    "-f", "segment", "-segment_time", String(SEGMENT_SEC), "-segment_format", "mp4", "-reset_timestamps", "1", "-strftime", "1",
    join(outDir, "%Y-%m-%dT%H-%M-%S.mp4"),
  ];
}

export function rtspFor(c: CameraConfig): string | null {
  if (!c.host) return null;
  return buildRtspUrl({ host: c.host, port: c.port ?? 554, path: c.path ?? "/", username: c.credentials?.username, password: c.credentials?.password });
}

export class Recorder {
  private procs = new Map<string, ChildProcess>();
  private backoff = new Map<string, number>();
  constructor(private dataDir: string, private log = console) {}

  dirFor(cameraId: string) { return join(this.dataDir, "recordings", cameraId); }

  ensure(cams: CameraConfig[]) {
    const wanted = new Set(cams.map((c) => c.cameraId));
    for (const [id, p] of this.procs) if (!wanted.has(id)) { p.kill("SIGINT"); this.procs.delete(id); }
    for (const c of cams) if (!this.procs.has(c.cameraId)) this.start(c);
  }

  private start(c: CameraConfig) {
    const url = rtspFor(c);
    if (!url) return;
    const dir = this.dirFor(c.cameraId);
    mkdirSync(dir, { recursive: true });
    const p = spawn("ffmpeg", ffmpegArgs(url, dir), { stdio: ["ignore", "ignore", "pipe"] });
    p.stderr?.on("data", (d) => this.log.warn(`[rec ${c.cameraId}] ${redactUrl(String(d)).trim()}`));
    p.on("error", (e) => this.log.error(`[rec ${c.cameraId}] ffmpeg not available: ${e.message}`));
    p.on("exit", () => {
      this.procs.delete(c.cameraId);
      const wait = Math.min((this.backoff.get(c.cameraId) ?? 5_000) * 2, 300_000);
      this.backoff.set(c.cameraId, wait);
      setTimeout(() => this.start(c), wait).unref();
    });
    this.procs.set(c.cameraId, p);
    this.log.info(`[rec ${c.cameraId}] recording from ${redactUrl(url)}`);
  }

  stopAll() { for (const p of this.procs.values()) p.kill("SIGINT"); this.procs.clear(); }
}

export function listSegments(dir: string, cameraId: string): Array<RecordingMeta & { path: string }> {
  let files: string[] = [];
  try { files = readdirSync(dir).filter((f) => f.endsWith(".mp4")); } catch { return []; }
  return files.map((f) => {
    const p = join(dir, f);
    const st = statSync(p);
    const started = f.replace(".mp4", "").replace(/T(\d\d)-(\d\d)-(\d\d)/, "T$1:$2:$3");
    return { id: f, cameraId, startedAt: new Date(started).toISOString(), bytes: st.size, kind: "continuous" as const, locked: false, path: p };
  });
}

/** Apply retention across all cameras on this storage. */
export function enforceRetention(root: string, cameraIds: string[], policy: { maxAgeDays: number; maxBytes: number; warnAt: number }) {
  const all = cameraIds.flatMap((id) => listSegments(join(root, "recordings", id), id));
  const plan = planRetention(all, policy);
  for (const id of plan.deleteIds) {
    const seg = all.find((s) => s.id === id);
    if (seg) try { unlinkSync(seg.path); } catch { /* already gone */ }
  }
  return plan;
}
