import { describe, expect, it } from "vitest";
import { SignJWT } from "jose";
import WebSocket from "ws";
import { createHub } from "./hub";

const J = "j".repeat(40), P = "p".repeat(40);
const token = (sub: string) => new SignJWT({}).setProtectedHeader({ alg: "HS256" }).setSubject(sub).setIssuer("around-you").setAudience("around-you-api").setExpirationTime("5m").sign(new TextEncoder().encode(J));

describe("realtime hub", () => {
  it("delivers only to the addressed user; rejects bad tokens and bad publishers", async () => {
    const { server } = createHub({ jwtSecret: J, publishSecret: P });
    await new Promise<void>((r) => server.listen(0, r));
    const port = (server.address() as { port: number }).port;
    const open = async (sub: string) => { const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?token=${await token(sub)}`); await new Promise((r) => ws.on("open", r)); return ws; };
    const alice = await open("alice"), bob = await open("bob");
    const got: string[] = [];
    alice.on("message", (m) => got.push(`alice:${m}`)); bob.on("message", (m) => got.push(`bob:${m}`));
    await new Promise((r) => setTimeout(r, 50));
    let r = await fetch(`http://127.0.0.1:${port}/publish`, { method: "POST", headers: { authorization: "Bearer wrong" }, body: "[]" });
    expect(r.status).toBe(401);
    r = await fetch(`http://127.0.0.1:${port}/publish`, { method: "POST", headers: { authorization: `Bearer ${P}` }, body: JSON.stringify([{ userId: "alice", event: { kind: "location", payload: { userId: "bob" } } }]) });
    expect(await r.json()).toEqual({ delivered: 1 });
    await new Promise((r2) => setTimeout(r2, 50));
    expect(got).toEqual(['alice:{"kind":"location","payload":{"userId":"bob"}}']);
    const bad = new WebSocket(`ws://127.0.0.1:${port}/ws?token=junk`);
    const code = await new Promise((r2) => bad.on("close", r2));
    expect(code).toBe(4401);
    alice.close(); bob.close(); server.close();
  });
});
