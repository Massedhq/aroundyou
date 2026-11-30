import { describe, expect, it } from "vitest";
import { matchRoute, rateLimited, dispatch } from "../lib/http";
import { routes } from "../lib/routes";

describe("API router", () => {
  it("has no duplicate method+path", () => {
    const keys = routes.map((r) => `${r.method} ${r.path}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it("matches params", () => {
    const m = matchRoute(routes, "GET", "/circles/0b9f6a62-3d3e-4b8e-9d55-7d8a1f0e2a11/members");
    expect(m.route?.path).toBe("/circles/:id/members");
    expect((m as { params: Record<string, string> }).params.id).toBe("0b9f6a62-3d3e-4b8e-9d55-7d8a1f0e2a11");
  });
  it("405 vs 404", async () => {
    expect((await dispatch(routes, new Request("http://x/api/health", { method: "DELETE" }))).status).toBe(405);
    expect((await dispatch(routes, new Request("http://x/api/nope"))).status).toBe(404);
  });
  it("rejects non-uuid ids before touching the DB", async () => {
    expect((await dispatch(routes, new Request("http://x/api/cameras/../../etc/recordings"))).status).toBe(404);
    expect((await dispatch(routes, new Request("http://x/api/places/1%20or%201=1", { method: "DELETE" }))).status).toBe(404);
  });
  it("protected routes require auth", async () => {
    process.env.AUTH_JWT_SECRET = "x".repeat(40);
    const r = await dispatch(routes, new Request("http://x/api/me"));
    expect(r.status).toBe(401);
    expect(await r.json()).toMatchObject({ ok: false, error: { code: "unauthorized" } });
  });
  it("health is public", async () => {
    const r = await dispatch(routes, new Request("http://x/api/health"));
    expect(r.status).toBe(200);
  });
  it("rate limits", () => {
    for (let i = 0; i < 5; i++) expect(rateLimited("k", 5, 60_000, 1000)).toBe(false);
    expect(rateLimited("k", 5, 60_000, 1000)).toBe(true);
    expect(rateLimited("k", 5, 60_000, 70_000)).toBe(false);
  });
  it("every safety-critical route exists", () => {
    for (const p of ["POST /safety/sos", "POST /auth/login", "POST /locations", "POST /bridge/report", "POST /me/delete", "GET /me/export"]) {
      expect(routes.some((r) => `${r.method} ${r.path}` === p), p).toBe(true);
    }
  });
});
