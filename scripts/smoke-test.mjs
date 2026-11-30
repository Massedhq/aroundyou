#!/usr/bin/env node
// End-to-end smoke test over HTTP. Usage: node scripts/smoke-test.mjs https://your-app.vercel.app
// Creates two throwaway accounts (smoke+<timestamp>@example.com). Safe to run against production; delete the accounts after.
const BASE = (process.argv[2] ?? "http://localhost:3000").replace(/\/$/, "");
const stamp = Date.now();
let failures = 0;
const ok = (cond, label) => { console.log(`${cond ? "✓" : "✗"} ${label}`); if (!cond) failures++; };
async function call(method, path, body, token) {
  const r = await fetch(BASE + "/api" + path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, json: await r.json().catch(() => null) };
}
const health = await call("GET", "/health");
ok(health.status === 200, "API health");
const dbh = await call("GET", "/health/db");
ok(dbh.json?.data?.ok === true, `Database reachable (PostGIS ${dbh.json?.data?.postgis ?? "missing"})`);
const users = [];
for (const n of ["a", "b"]) {
  const email = `smoke+${n}${stamp}@example.com`;
  const reg = await call("POST", "/auth/register", { email, password: "Smoke-test-123", displayName: `Smoke ${n}`, acceptedTermsVersion: "smoke", ageAttestation: "13_or_older" });
  ok(reg.status === 200, `register ${n}`);
  const login = await call("POST", "/auth/login", { email, password: "Smoke-test-123", platform: "android", deviceName: "smoke" });
  ok(login.status === 200, `login ${n}`);
  users.push(login.json?.data);
}
const [a, b] = users;
ok((await call("GET", "/me")).status === 401, "unauthenticated /me is 401");
const circle = await call("POST", "/circles", { name: "Smoke", kind: "family" }, a.accessToken);
ok(circle.status === 200, "create circle");
const inv = await call("POST", `/circles/${circle.json.data.id}/invites`, {}, a.accessToken);
const join = await call("POST", "/invites/accept", { code: inv.json.data.code }, b.accessToken);
ok(join.status === 200, "accept invite");
await call("PUT", "/sharing", { circleId: circle.json.data.id, precision: "precise", shareSpeed: true, shareBattery: true, expiresAt: null }, b.accessToken);
const now = new Date().toISOString();
const loc = await call("POST", "/locations", { deviceId: b.deviceId, samples: [{ lat: 33.1507, lng: -96.8236, accuracy: 8, speed: 0, heading: null, altitude: null, recordedAt: now, battery: 0.7, isCharging: false, motion: "stationary" }] }, b.accessToken);
ok(loc.json?.data?.accepted === 1, "location ingest");
const members = await call("GET", `/circles/${circle.json.data.id}/members`, null, a.accessToken);
const seen = members.json?.data?.find((m) => !m.isMe);
ok(seen?.location?.lat === 33.1507 && seen?.freshness === "live", "member sees shared live location");
const rep = await call("GET", "/reports?lat=33.15&lng=-96.82", null, a.accessToken);
ok(rep.status === 200, "nearby road reports");
const comp = await call("GET", "/cameras/compatibility?q=arlo");
ok(comp.json?.data?.[0]?.status === "pending_partnership", "Arlo honestly marked pending partnership");
const sos = await call("POST", "/safety/sos", { trigger: "manual_button", location: { lat: 33.15, lng: -96.82 }, accuracy: 10 }, b.accessToken);
ok(sos.json?.data?.notifiedMembers === 1, "SOS reaches circle member");
const notifs = await call("GET", "/notifications", null, a.accessToken);
ok(notifs.json?.data?.some((n) => n.type === "sos"), "SOS notification in activity feed");
const iso = await call("GET", `/circles/${circle.json.data.id}/members`, null, (await call("POST", "/auth/refresh", { refreshToken: a.refreshToken })).json?.data?.accessToken);
ok(iso.status === 200, "refresh token rotation issues a working access token");
console.log(failures ? `\n${failures} check(s) failed` : "\nAll smoke checks passed");
process.exit(failures ? 1 : 0);
