import type { BridgeState } from "./state";

export interface CameraConfig {
  cameraId: string; method: string; host: string | null; port: number | null; path: string | null;
  credentials: { username: string; password: string } | null;
}
export interface BridgeConfig { cameras: CameraConfig[]; retention: Array<{ label: string; retentionDays: number; maxBytes: number | null }> }

/** Outbound-only HTTPS to the Around You API. The bridge never opens inbound ports. */
export class CloudClient {
  constructor(private s: BridgeState, private fetchImpl: typeof fetch = fetch) {}
  private headers() { return { "content-type": "application/json", "x-bridge-id": this.s.bridgeId, authorization: `Bridge ${this.s.bridgeSecret}` }; }
  private async req<T>(method: string, path: string, body?: unknown): Promise<T> {
    const r = await this.fetchImpl(`${this.s.apiUrl}/api${path}`, { method, headers: this.headers(), body: body ? JSON.stringify(body) : undefined });
    const j = (await r.json()) as { ok: boolean; data: T; error?: { message: string } };
    if (!j.ok) throw new Error(`${method} ${path}: ${j.error?.message ?? r.status}`);
    return j.data;
  }
  config() { return this.req<BridgeConfig>("GET", "/bridge/config"); }
  report(body: unknown) { return this.req<{ accepted: number; rejectedCameraIds: string[] }>("POST", "/bridge/report", body); }
}

export async function pair(apiUrl: string, pairingCode: string, version: string, fetchImpl: typeof fetch = fetch): Promise<BridgeState> {
  const r = await fetchImpl(`${apiUrl.replace(/\/$/, "")}/api/bridge/pair`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pairingCode, version }) });
  const j = (await r.json()) as { ok: boolean; data: { bridgeId: string; bridgeSecret: string }; error?: { message: string } };
  if (!j.ok) throw new Error(j.error?.message ?? "Pairing failed");
  return { ...j.data, apiUrl: apiUrl.replace(/\/$/, "") };
}
