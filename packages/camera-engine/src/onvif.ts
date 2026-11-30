import type { DiscoveredDevice } from "./adapter";

/**
 * ONVIF WS-Discovery helpers (pure — sockets live in the Home Bridge).
 * Probe is sent as UDP multicast to 239.255.255.250:3702.
 */
export const WS_DISCOVERY_ADDR = "239.255.255.250";
export const WS_DISCOVERY_PORT = 3702;

export function buildProbe(messageId: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<e:Envelope xmlns:e="http://www.w3.org/2003/05/soap-envelope"
 xmlns:w="http://schemas.xmlsoap.org/ws/2004/08/addressing"
 xmlns:d="http://schemas.xmlsoap.org/ws/2005/04/discovery"
 xmlns:dn="http://www.onvif.org/ver10/network/wsdl">
 <e:Header>
  <w:MessageID>uuid:${messageId}</w:MessageID>
  <w:To e:mustUnderstand="true">urn:schemas-xmlsoap-org:ws:2005:04:discovery</w:To>
  <w:Action e:mustUnderstand="true">http://schemas.xmlsoap.org/ws/2005/04/discovery/Probe</w:Action>
 </e:Header>
 <e:Body><d:Probe><d:Types>dn:NetworkVideoTransmitter</d:Types></d:Probe></e:Body>
</e:Envelope>`;
}

const tag = (xml: string, name: string) => {
  const m = xml.match(new RegExp(`<(?:[\\w-]+:)?${name}[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`));
  return m?.[1]?.trim() ?? "";
};

/** Parse a ProbeMatch response into a device. Returns null if not an NVT. */
export function parseProbeMatch(xml: string, fromAddress: string): DiscoveredDevice | null {
  if (!/ProbeMatch/.test(xml)) return null;
  const xaddrs = tag(xml, "XAddrs").split(/\s+/).filter(Boolean);
  const scopes = tag(xml, "Scopes").split(/\s+/).filter(Boolean);
  const scope = (key: string) => {
    const s = scopes.find((x) => x.includes(`/onvif.org/${key}/`) || x.includes(`onvif://www.onvif.org/${key}/`));
    return s ? decodeURIComponent(s.split("/").pop() ?? "") : undefined;
  };
  let port: number | undefined;
  try {
    if (xaddrs[0]) port = Number(new URL(xaddrs[0]).port) || 80;
  } catch {
    /* malformed xaddr */
  }
  return {
    method: "onvif",
    address: fromAddress,
    port,
    xaddrs,
    scopes,
    manufacturer: scope("mfr") ?? scope("manufacturer"),
    model: scope("hardware") ?? scope("name"),
  };
}

/** Deduplicate discovery results from repeated probes. */
export function mergeDiscoveries(list: DiscoveredDevice[]): DiscoveredDevice[] {
  const map = new Map<string, DiscoveredDevice>();
  for (const d of list) map.set(`${d.address}:${d.port ?? ""}`, { ...map.get(`${d.address}:${d.port ?? ""}`), ...d });
  return [...map.values()];
}

/* ------------------------------------------------------------------ */
/* RTSP                                                                */
/* ------------------------------------------------------------------ */

/** Common vendor RTSP path templates, used as suggestions only. */
export const RTSP_PATH_HINTS: Record<string, string[]> = {
  reolink: ["/h264Preview_01_main", "/h264Preview_01_sub"],
  tapo: ["/stream1", "/stream2"],
  hikvision: ["/Streaming/Channels/101", "/Streaming/Channels/102"],
  dahua: ["/cam/realmonitor?channel=1&subtype=0"],
  amcrest: ["/cam/realmonitor?channel=1&subtype=0"],
  lorex: ["/cam/realmonitor?channel=1&subtype=0"],
  foscam: ["/videoMain", "/videoSub"],
  eufy: ["/live0"],
  wyze: ["/live"],
};

export function buildRtspUrl(o: { host: string; port?: number; path?: string; username?: string; password?: string }): string {
  const auth = o.username ? `${encodeURIComponent(o.username)}:${encodeURIComponent(o.password ?? "")}@` : "";
  const path = o.path ? (o.path.startsWith("/") ? o.path : `/${o.path}`) : "/";
  return `rtsp://${auth}${o.host}:${o.port ?? 554}${path}`;
}

/** Never log or return credentials. */
export function redactUrl(url: string): string {
  return url.replace(/\/\/([^:@/]+)(:[^@/]*)?@/, "//***:***@");
}

/** Only private-range hosts may be added through the Home Bridge. Blocks SSRF to public IPs / metadata endpoints. */
export function isPrivateLanHost(host: string): boolean {
  const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return /\.local$/i.test(host) || /^[a-z0-9-]+$/i.test(host); // mDNS or bare LAN hostname
  const [a, b] = [Number(m[1]), Number(m[2])];
  if ([m[1], m[2], m[3], m[4]].some((x) => Number(x) > 255)) return false;
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 169 && b === 254) return false; // link-local incl. cloud metadata
  return false;
}
