import { createServer } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { jwtVerify } from "jose";
import { WebSocketServer, type WebSocket } from "ws";

/**
 * Per-user push channel. Clients authenticate with their short-lived
 * access token; the API publishes {userId, event} over HTTPS with a
 * shared secret. The API decides WHO receives an event (authorization
 * already applied); this hub only delivers. Payloads are hints — clients
 * refetch details through the authorized REST API.
 */
export function createHub(o: { jwtSecret: string; publishSecret: string; maxSocketsPerUser?: number }) {
  const sockets = new Map<string, Set<WebSocket>>();
  const server = createServer(async (req, res) => {
    if (req.url === "/health") { res.end(JSON.stringify({ ok: true, users: sockets.size })); return; }
    if (req.method !== "POST" || req.url !== "/publish") { res.writeHead(404).end(); return; }
    const given = Buffer.from(String(req.headers.authorization ?? ""));
    const want = Buffer.from(`Bearer ${o.publishSecret}`);
    if (given.length !== want.length || !timingSafeEqual(given, want)) { res.writeHead(401).end(); return; }
    let body = "";
    for await (const c of req) { body += c; if (body.length > 256_000) { res.writeHead(413).end(); return; } }
    const msgs = JSON.parse(body) as Array<{ userId: string; event: { kind: string; payload: unknown } }>;
    let delivered = 0;
    for (const m of msgs) for (const ws of sockets.get(m.userId) ?? []) { ws.send(JSON.stringify(m.event)); delivered++; }
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ delivered }));
  });
  const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 4096 });
  wss.on("connection", async (ws, req) => {
    const token = new URL(req.url ?? "", "http://x").searchParams.get("token") ?? "";
    let userId: string;
    try {
      const { payload } = await jwtVerify(token, new TextEncoder().encode(o.jwtSecret), { issuer: "around-you", audience: "around-you-api", algorithms: ["HS256"] });
      userId = String(payload.sub);
      // Close when the access token expires; client reconnects with a fresh one.
      const ms = (Number(payload.exp) * 1000) - Date.now();
      setTimeout(() => ws.close(4001, "token expired"), Math.max(0, ms)).unref();
    } catch { ws.close(4401, "unauthorized"); return; }
    const set = sockets.get(userId) ?? new Set();
    if (set.size >= (o.maxSocketsPerUser ?? 5)) { ws.close(4429, "too many connections"); return; }
    set.add(ws); sockets.set(userId, set);
    const ping = setInterval(() => ws.ping(), 25_000);
    ws.on("message", () => { /* clients don't send; ignore */ });
    ws.on("close", () => { clearInterval(ping); set.delete(ws); if (!set.size) sockets.delete(userId); });
  });
  return { server, sockets };
}
