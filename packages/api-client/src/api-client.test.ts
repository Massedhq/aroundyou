import { describe, expect, it } from "vitest";
import { AroundYouClient, ApiError, memoryTokenStore } from "./index";

describe("api client", () => {
  it("refreshes once for parallel 401s and retries", async () => {
    const store = memoryTokenStore();
    await store.set({ accessToken: "old", refreshToken: "r1" });
    let refreshCalls = 0;
    const fake = (async (url: string, init: RequestInit) => {
      const h = new Headers(init.headers);
      if (url.endsWith("/api/auth/refresh")) {
        refreshCalls++;
        return new Response(JSON.stringify({ ok: true, data: { accessToken: "new", refreshToken: "r2" } }));
      }
      if (h.get("authorization") === "Bearer new") return new Response(JSON.stringify({ ok: true, data: { hi: 1 } }));
      return new Response(JSON.stringify({ ok: false, error: { code: "unauthorized", message: "x" } }), { status: 401 });
    }) as unknown as typeof fetch;
    const c = new AroundYouClient("https://api", store, fake);
    const [a, b] = await Promise.all([c.get("/a"), c.get("/b")]);
    expect(a).toEqual({ hi: 1 });
    expect(b).toEqual({ hi: 1 });
    expect(refreshCalls).toBe(1);
    expect(await store.getRefresh()).toBe("r2");
  });
  it("signs out when refresh fails", async () => {
    const store = memoryTokenStore();
    await store.set({ accessToken: "old", refreshToken: "bad" });
    let signedOut = false;
    const fake = (async () => new Response(JSON.stringify({ ok: false, error: { code: "unauthorized", message: "x" } }), { status: 401 })) as unknown as typeof fetch;
    const c = new AroundYouClient("https://api", store, fake, () => (signedOut = true));
    await expect(c.get("/a")).rejects.toBeInstanceOf(ApiError);
    expect(signedOut).toBe(true);
    expect(await store.getAccess()).toBeNull();
  });
});
