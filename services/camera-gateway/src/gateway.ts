import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { randomUUID } from "node:crypto";
import { jwtVerify } from "jose";
import { WebSocketServer, type WebSocket } from "ws";

/**
 * Signaling relay for remote live view. Media flows peer-to-peer (WebRTC)
 * between the phone and the user's Home Bridge (go2rtc); this service only
 * passes SDP offers/answers. Bridges connect OUTBOUND, so no home ports are opened.
 * Strict NATs may need a TURN server (see COSTS.md) — not bundled.
 */
export interface GatewayOptions {
  ticketSecret: string;
  verifyBridge: (bridgeId: string, authorization: string) => Promise<boolean>;
  allowedOrigins: string[];
}

export function createGateway(o: GatewayOptions) {
  const bridges = new Map<string, WebSocket>();
  const pending = new Map<string, { resolve: (v: string) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }>();
  const askBridge = (ws: WebSocket, msg: Record<string, unknown>, timeoutMs = 15_000) => {
    const id = randomUUID();
    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => { pending.delete(id); reject(new Error("Bridge did not answer in time")); }, timeoutMs);
      pending.set(id, { resolve, reject, timer });
      ws.send(JSON.stringify({ id, ...msg }));
    });
  };
  const verifyTicket = async (req: IncomingMessage) => {
    const ticket = (req.headers.authorization ?? "").replace(/^Bearer /, "");
    const { payload } = await jwtVerify(ticket, new TextEncoder().encode(o.ticketSecret), { audience: "camera-gateway", algorithms: ["HS256"] });
    return { cameraId: String(payload.cam), bridgeId: String(payload.bridge) };
  };

  const send = (res: ServerResponse, status: number, body: string, type = "application/json") => {
    res.writeHead(status, { "content-type": type, "cache-control": "no-store" });
    res.end(body);
  };
  const cors = (req: IncomingMessage, res: ServerResponse) => {
    const origin = req.headers.origin;
    if (origin && o.allowedOrigins.includes(origin)) { res.setHeader("access-control-allow-origin", origin); res.setHeader("vary", "origin"); }
    res.setHeader("access-control-allow-headers", "content-type, authorization");
    res.setHeader("access-control-allow-methods", "POST, OPTIONS");
  };

  const server = createServer(async (req, res) => {
    cors(req, res);
    if (req.method === "OPTIONS") return send(res, 204, "");
    if (req.url === "/health") return send(res, 200, JSON.stringify({ ok: true, bridges: bridges.size }));
    if (req.method === "GET" && (req.url === "/snapshot" || req.url?.startsWith("/snapshot?"))) {
      let claims: { cameraId: string; bridgeId: string };
      try { claims = await verifyTicket(req); } catch { return send(res, 401, '{"error":"invalid or expired ticket"}'); }
      const ws = bridges.get(claims.bridgeId);
      if (!ws) return send(res, 503, '{"error":"Home Bridge is offline"}');
      try {
        const b64 = await askBridge(ws, { type: "snapshot", cameraId: claims.cameraId }, 12_000);
        // Never cache at the HTTP layer: the URL alone doesn't identify the camera (the ticket does).
        res.writeHead(200, { "content-type": "image/jpeg", "cache-control": "no-store", vary: "Authorization" });
        return res.end(Buffer.from(b64, "base64"));
      } catch (e) { return send(res, 502, JSON.stringify({ error: (e as Error).message })); }
    }
    if (req.method !== "POST" || !req.url?.startsWith("/webrtc")) return send(res, 404, '{"error":"not found"}');
    let claims: { cameraId: string; bridgeId: string };
    try { claims = await verifyTicket(req); } catch { return send(res, 401, '{"error":"invalid or expired ticket"}'); }
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const c of req) { size += (c as Buffer).length; if (size > 64_000) return send(res, 413, '{"error":"offer too large"}'); chunks.push(c as Buffer); }
    const ws = bridges.get(claims.bridgeId);
    if (!ws) return send(res, 503, '{"error":"Home Bridge is offline"}');
    try {
      const sdp = await askBridge(ws, { type: "webrtc_offer", cameraId: claims.cameraId, sdp: Buffer.concat(chunks).toString("utf8") });
      send(res, 201, sdp, "application/sdp");
    } catch (e) { send(res, 502, JSON.stringify({ error: (e as Error).message })); }
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 2_000_000 });
  server.on("upgrade", async (req, socket, head) => {
    const id = String(req.headers["x-bridge-id"] ?? "");
    const auth = String(req.headers.authorization ?? "");
    if (req.url !== "/bridge" || !id || !(await o.verifyBridge(id, auth).catch(() => false))) {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n"); socket.destroy(); return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      bridges.get(id)?.close(4000, "replaced");
      bridges.set(id, ws);
      ws.on("message", (raw) => {
        const m = JSON.parse(String(raw)) as { id: string; sdp?: string; jpeg?: string; error?: string };
        const p = pending.get(m.id);
        if (!p) return;
        clearTimeout(p.timer); pending.delete(m.id);
        const v = m.sdp ?? m.jpeg;
        v ? p.resolve(v) : p.reject(new Error(m.error ?? "bridge error"));
      });
      ws.on("close", () => { if (bridges.get(id) === ws) bridges.delete(id); });
    });
  });
  return { server, bridges };
}
