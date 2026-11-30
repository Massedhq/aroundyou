import { describe, expect, it } from "vitest";
import { SignJWT } from "jose";
import WebSocket from "ws";
import { createGateway } from "./gateway";

const SECRET = "g".repeat(40);
const ticket = (cam: string, bridge: string, exp = "60s") => new SignJWT({ cam, bridge }).setProtectedHeader({ alg: "HS256" }).setAudience("camera-gateway").setExpirationTime(exp).sign(new TextEncoder().encode(SECRET));

describe("camera gateway", () => {
  it("relays SDP between viewer and authenticated bridge; rejects bad tickets and fake bridges", async () => {
    const { server } = createGateway({ ticketSecret: SECRET, allowedOrigins: [], verifyBridge: async (id, a) => id === "b1" && a === "Bridge ok" });
    await new Promise<void>((r) => server.listen(0, r));
    const port = (server.address() as { port: number }).port;
    // fake bridge rejected
    await expect(new Promise((res, rej) => { const w = new WebSocket(`ws://127.0.0.1:${port}/bridge`, { headers: { "x-bridge-id": "b1", authorization: "Bridge nope" } }); w.on("open", res); w.on("error", rej); })).rejects.toBeTruthy();
    // bridge offline
    let r = await fetch(`http://127.0.0.1:${port}/webrtc`, { method: "POST", headers: { authorization: `Bearer ${await ticket("c1", "b1")}` }, body: "v=0 offer" });
    expect(r.status).toBe(503);
    // real bridge
    const ws = new WebSocket(`ws://127.0.0.1:${port}/bridge`, { headers: { "x-bridge-id": "b1", authorization: "Bridge ok" } });
    await new Promise((res) => ws.on("open", res));
    ws.on("message", (raw) => { const m = JSON.parse(String(raw)); ws.send(JSON.stringify(m.type === "snapshot" ? { id: m.id, jpeg: Buffer.from("JPEGDATA").toString("base64") } : { id: m.id, sdp: `answer-for-${m.cameraId}:${m.sdp}` })); });
    r = await fetch(`http://127.0.0.1:${port}/webrtc`, { method: "POST", headers: { authorization: `Bearer ${await ticket("c1", "b1")}` }, body: "v=0 offer" });
    expect(r.status).toBe(201);
    expect(await r.text()).toBe("answer-for-c1:v=0 offer");
    const snap = await fetch(`http://127.0.0.1:${port}/snapshot`, { headers: { authorization: `Bearer ${await ticket("c1", "b1")}` } });
    expect(snap.headers.get("content-type")).toBe("image/jpeg");
    expect(snap.headers.get("cache-control")).toBe("no-store");
    expect(Buffer.from(await snap.arrayBuffer()).toString()).toBe("JPEGDATA");
    expect((await fetch(`http://127.0.0.1:${port}/snapshot`, { headers: { authorization: "Bearer junk" } })).status).toBe(401);
    r = await fetch(`http://127.0.0.1:${port}/webrtc`, { method: "POST", headers: { authorization: "Bearer junk" }, body: "x" });
    expect(r.status).toBe(401);
    ws.close(); server.close();
  });
});
