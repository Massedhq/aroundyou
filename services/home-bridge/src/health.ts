import { Socket } from "node:net";

/** Cheap liveness check: can we open the camera's RTSP/ONVIF port? */
export function tcpReachable(host: string, port: number, timeoutMs = 3000): Promise<boolean> {
  return new Promise((resolve) => {
    const s = new Socket();
    const done = (ok: boolean) => { s.destroy(); resolve(ok); };
    s.setTimeout(timeoutMs);
    s.once("connect", () => done(true)).once("timeout", () => done(false)).once("error", () => done(false));
    s.connect(port, host);
  });
}
