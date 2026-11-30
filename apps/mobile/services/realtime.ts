import { REALTIME_URL } from "./config";
import { secureTokens } from "./secure-tokens";

/** Hint channel: on any event, refetch through the authorized API. Falls back to polling when unavailable. */
export function connectRealtime(onEvent: (e: { kind: string; payload: unknown }) => void): () => void {
  const base = REALTIME_URL;
  if (!base) return () => {};
  let ws: WebSocket | null = null, stopped = false, retry = 1000;
  const open = async () => {
    const token = await secureTokens.getAccess();
    if (!token || stopped) return;
    ws = new WebSocket(`${base.replace(/^http/, "ws")}/ws?token=${encodeURIComponent(token)}`);
    ws.onopen = () => { retry = 1000; };
    ws.onmessage = (m) => { try { onEvent(JSON.parse(String(m.data))); } catch { /* ignore */ } };
    ws.onclose = () => { if (!stopped) setTimeout(open, (retry = Math.min(retry * 2, 60_000))); };
  };
  open();
  return () => { stopped = true; ws?.close(); };
}
