import { randomUUID } from "node:crypto";
import { createSocket } from "node:dgram";
import { buildProbe, mergeDiscoveries, parseProbeMatch, WS_DISCOVERY_ADDR, WS_DISCOVERY_PORT, type DiscoveredDevice } from "@around-you/camera-engine";

/** ONVIF WS-Discovery on the local network (UDP multicast). */
export function discoverOnvif(timeoutMs = 4000): Promise<DiscoveredDevice[]> {
  return new Promise((resolve, reject) => {
    const sock = createSocket({ type: "udp4", reuseAddr: true });
    const found: DiscoveredDevice[] = [];
    sock.on("message", (msg, rinfo) => {
      const d = parseProbeMatch(msg.toString("utf8"), rinfo.address);
      if (d) found.push(d);
    });
    sock.on("error", (e) => { sock.close(); reject(e); });
    sock.bind(0, () => {
      const probe = Buffer.from(buildProbe(randomUUID()));
      // Send twice — UDP is lossy.
      sock.send(probe, WS_DISCOVERY_PORT, WS_DISCOVERY_ADDR);
      setTimeout(() => sock.send(probe, WS_DISCOVERY_PORT, WS_DISCOVERY_ADDR), 500);
    });
    setTimeout(() => { sock.close(); resolve(mergeDiscoveries(found)); }, timeoutMs);
  });
}
