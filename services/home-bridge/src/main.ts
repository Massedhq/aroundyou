import { statfsSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import WebSocket from "ws";
import { CloudClient, pair, type CameraConfig } from "./cloud";
import { discoverOnvif } from "./discovery";
import { enforceRetention, listSegments, Recorder } from "./recorder";
import { localWebrtcAnswer, writeGo2rtcConfig } from "./go2rtc";
import { tcpReachable } from "./health";
import { verifyCamera } from "./verify";
import { grabSnapshot } from "./snapshot";
import { DATA_DIR, loadState, saveState } from "./state";

const VERSION = "0.1.0";
const cmd = process.argv[2] ?? "run";

if (cmd === "pair") {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const apiUrl = process.env.AROUND_YOU_API_URL ?? (await rl.question("Around You URL (e.g. https://app.aroundyou.example): "));
  const code = process.env.PAIRING_CODE ?? (await rl.question("Pairing code from the app: "));
  rl.close();
  saveState(await pair(apiUrl, code.trim(), VERSION));
  console.log("Paired. Start the bridge with: pnpm start (or docker compose up -d)");
  process.exit(0);
}

if (cmd === "discover") {
  const found = await discoverOnvif();
  console.log(found.length ? found.map((d) => `${d.address}:${d.port ?? 80}  ${d.manufacturer ?? "?"} ${d.model ?? ""}`).join("\n") : "No ONVIF cameras answered. Some cameras need ONVIF enabled in their own app.");
  process.exit(0);
}

const state = loadState();
if (!state) { console.error("Not paired yet. Run: pnpm pair"); process.exit(1); }
const cloud = new CloudClient(state);
const recorder = new Recorder(DATA_DIR);
let cameras: CameraConfig[] = [];
const lastStatus = new Map<string, "online" | "offline">();
const reported = new Set<string>();
const verified = new Map<string, { at: number; capabilities: string[]; error: string | null }>();

async function syncConfig() {
  try {
    const cfg = await cloud.config();
    cameras = cfg.cameras;
    writeGo2rtcConfig(join(DATA_DIR, "go2rtc.yaml"), cameras);
    if (process.env.RECORDING_ENABLED !== "false") recorder.ensure(cameras);
  } catch (e) { console.error("[bridge] config sync failed:", (e as Error).message); }
}

async function heartbeat() {
  const statuses = await Promise.all(cameras.filter((c) => c.host).map(async (c) => {
    const up = await tcpReachable(c.host!, c.port ?? 554);
    lastStatus.set(c.cameraId, up ? "online" : "offline");
    let v = verified.get(c.cameraId);
    if (up && (!v || Date.now() - v.at > 60 * 60_000)) {
      const r = await verifyCamera(c);
      v = { at: Date.now(), ...r };
      verified.set(c.cameraId, v);
    }
    return { cameraId: c.cameraId, status: up ? ("online" as const) : ("offline" as const), verifiedCapabilities: v?.capabilities as never, lastError: up ? v?.error ?? null : "Camera not reachable on the network" };
  }));
  const recordings = cameras.flatMap((c) => listSegments(recorder.dirFor(c.cameraId), c.cameraId))
    .filter((s) => !reported.has(s.id) && Date.now() - Date.parse(s.startedAt) > 310_000) // completed segments only
    .slice(0, 400)
    .map((s) => { reported.add(s.id); return { cameraId: s.cameraId, kind: "continuous" as const, startedAt: s.startedAt, endedAt: new Date(Date.parse(s.startedAt) + 300_000).toISOString(), bytes: s.bytes, storageRef: `${s.cameraId}/${s.id}` }; });
  let storage;
  try { const fs = statfsSync(DATA_DIR); storage = { label: "Bridge disk", capacityBytes: fs.blocks * fs.bsize, usedBytes: (fs.blocks - fs.bavail) * fs.bsize }; } catch { /* unsupported FS */ }
  try { await cloud.report({ cameras: statuses, recordings, storage }); } catch (e) { console.error("[bridge] report failed:", (e as Error).message); }
}

function retention() {
  const plan = enforceRetention(DATA_DIR, cameras.map((c) => c.cameraId), {
    maxAgeDays: Number(process.env.RETENTION_DAYS ?? 14),
    maxBytes: Number(process.env.RETENTION_MAX_GB ?? 200) * 1024 ** 3,
    warnAt: 0.9,
  });
  if (plan.deleteIds.length) console.log(`[bridge] retention removed ${plan.deleteIds.length} segments`);
}

/** Outbound WebSocket to the camera gateway for live-view signaling. */
function connectGateway() {
  const url = process.env.CAMERA_GATEWAY_WS_URL;
  if (!url) { console.log("[bridge] CAMERA_GATEWAY_WS_URL not set — remote live view disabled (local recording still works)."); return; }
  const ws = new WebSocket(url, { headers: { "x-bridge-id": state!.bridgeId, authorization: `Bridge ${state!.bridgeSecret}` } });
  ws.on("message", async (raw) => {
    const msg = JSON.parse(String(raw)) as { id: string; type: "webrtc_offer" | "snapshot"; cameraId: string; sdp: string };
    const cam = cameras.find((c) => c.cameraId === msg.cameraId);
    if (msg.type === "snapshot" && cam) {
      try { ws.send(JSON.stringify({ id: msg.id, jpeg: (await grabSnapshot(cam)).toString("base64") })); }
      catch (e) { ws.send(JSON.stringify({ id: msg.id, error: (e as Error).message })); }
      return;
    }
    if (msg.type !== "webrtc_offer" || !cam) {
      ws.send(JSON.stringify({ id: msg.id, error: "unknown camera" }));
      return;
    }
    try { ws.send(JSON.stringify({ id: msg.id, sdp: await localWebrtcAnswer(msg.cameraId, msg.sdp) })); }
    catch (e) { ws.send(JSON.stringify({ id: msg.id, error: (e as Error).message })); }
  });
  ws.on("close", () => setTimeout(connectGateway, 10_000));
  ws.on("error", (e) => console.error("[bridge] gateway:", e.message));
}

console.log(`[bridge] Around You Home Bridge ${VERSION} — ${state.bridgeId}`);
await syncConfig();
await heartbeat();
connectGateway();
setInterval(syncConfig, 5 * 60_000);
setInterval(heartbeat, 60_000);
setInterval(retention, 60 * 60_000);
process.on("SIGTERM", () => { recorder.stopAll(); process.exit(0); });
process.on("SIGINT", () => { recorder.stopAll(); process.exit(0); });
