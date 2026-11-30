import { describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync, mkdirSync, existsSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { capabilitiesFromXml, usernameToken } from "./onvif-client";
import { ffmpegArgs, enforceRetention, listSegments } from "./recorder";
import { go2rtcYaml } from "./go2rtc";
import { snapshotArgs } from "./snapshot";
import { pair, CloudClient } from "./cloud";

describe("home bridge", () => {
  it("builds WS-Security digest tokens without leaking the password", () => {
    const tok = usernameToken("admin", "s3cret");
    expect(tok).toContain("<Username>admin</Username>");
    expect(tok).not.toContain("s3cret");
    expect(tok).toMatch(/PasswordDigest">[A-Za-z0-9+/=]{28}</);
  });
  it("derives only declared ONVIF capabilities", () => {
    expect(capabilitiesFromXml("<tds:Capabilities><tt:Media><tt:XAddr>x</tt:XAddr></tt:Media></tds:Capabilities>")).toEqual(["live_view", "snapshot"]);
    expect(capabilitiesFromXml("<tt:PTZ><tt:XAddr>http://x/ptz</tt:XAddr></tt:PTZ>")).toContain("ptz");
  });
  it("records with stream copy into 5-minute segments", () => {
    const a = ffmpegArgs("rtsp://u:p@192.168.1.4:554/s", "/rec");
    expect(a).toContain("copy");
    expect(a[a.indexOf("-segment_time") + 1]).toBe("300");
  });
  it("snapshots grab exactly one scaled frame to stdout", () => {
    const a = snapshotArgs("rtsp://192.168.1.4:554/s");
    expect(a[a.indexOf("-frames:v") + 1]).toBe("1");
    expect(a.at(-1)).toBe("pipe:1");
  });
  it("go2rtc listens on localhost only", () => {
    const y = go2rtcYaml([{ cameraId: "c1", method: "rtsp", host: "192.168.1.4", port: 554, path: "/s", credentials: null }]);
    expect(y).toContain('listen: "127.0.0.1:1984"');
    expect(y).toContain('"c1": "rtsp://192.168.1.4:554/s"');
  });
  it("enforces retention on disk", () => {
    const root = mkdtempSync(join(tmpdir(), "ay-"));
    const dir = join(root, "recordings", "cam");
    mkdirSync(dir, { recursive: true });
    const old = "2020-01-01T00-00-00.mp4";
    const fresh = new Date().toISOString().slice(0, 19).replace(/:/g, "-") + ".mp4";
    writeFileSync(join(dir, old), "x".repeat(100));
    writeFileSync(join(dir, fresh), "x".repeat(100));
    expect(listSegments(dir, "cam")).toHaveLength(2);
    enforceRetention(root, ["cam"], { maxAgeDays: 14, maxBytes: 1e9, warnAt: 0.9 });
    expect(existsSync(join(dir, old))).toBe(false);
    expect(existsSync(join(dir, fresh))).toBe(true);
    void utimesSync;
  });
  it("pairs and authenticates with bridge headers", async () => {
    let seen: Headers | null = null;
    const fake = (async (url: string, init: RequestInit) => {
      if (url.endsWith("/bridge/pair")) return new Response(JSON.stringify({ ok: true, data: { bridgeId: "b", bridgeSecret: "s" } }));
      seen = new Headers(init.headers);
      return new Response(JSON.stringify({ ok: true, data: { cameras: [], retention: [] } }));
    }) as unknown as typeof fetch;
    const st = await pair("https://api.example/", "ABCD2345", "0.1.0", fake);
    expect(st.apiUrl).toBe("https://api.example");
    await new CloudClient(st, fake).config();
    expect(seen!.get("authorization")).toBe("Bridge s");
    expect(seen!.get("x-bridge-id")).toBe("b");
  });
});
