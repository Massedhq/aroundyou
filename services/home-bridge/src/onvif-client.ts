import { createHash, randomBytes } from "node:crypto";
import type { CameraCapability } from "@around-you/shared-types";

/**
 * Minimal ONVIF SOAP client with WS-UsernameToken (PasswordDigest).
 * Used to verify credentials, read stream URIs and detect PTZ/audio.
 */
export function usernameToken(user: string, pass: string, now = new Date()) {
  const nonce = randomBytes(16);
  const created = now.toISOString();
  const digest = createHash("sha1").update(Buffer.concat([nonce, Buffer.from(created), Buffer.from(pass)])).digest("base64");
  return `<Security s:mustUnderstand="1" xmlns="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd"><UsernameToken><Username>${esc(user)}</Username><Password Type="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-username-token-profile-1.0#PasswordDigest">${digest}</Password><Nonce EncodingType="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-soap-message-security-1.0#Base64Binary">${nonce.toString("base64")}</Nonce><Created xmlns="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-utility-1.0.xsd">${created}</Created></UsernameToken></Security>`;
}
const esc = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[c]!);

export async function soap(url: string, body: string, user?: string, pass?: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const header = user ? `<s:Header>${usernameToken(user, pass ?? "")}</s:Header>` : "";
  const env = `<?xml version="1.0" encoding="UTF-8"?><s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope">${header}<s:Body xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:xsd="http://www.w3.org/2001/XMLSchema">${body}</s:Body></s:Envelope>`;
  const r = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/soap+xml; charset=utf-8" }, body: env, signal: AbortSignal.timeout(8000) });
  const text = await r.text();
  if (!r.ok || /<(\w+:)?Fault>/.test(text)) throw new Error(/NotAuthorized/i.test(text) ? "Camera rejected the username/password" : `ONVIF error ${r.status}`);
  return text;
}

/** Infer capabilities from GetCapabilities response. Conservative: only what the device declares. */
export function capabilitiesFromXml(xml: string): CameraCapability[] {
  const caps = new Set<CameraCapability>(["live_view", "snapshot"]);
  if (/<(\w+:)?PTZ>[\s\S]*?<(\w+:)?XAddr>/.test(xml)) caps.add("ptz");
  if (/<(\w+:)?Events>[\s\S]*?<(\w+:)?XAddr>/.test(xml)) caps.add("motion_events");
  if (/AudioOutputs>\s*[1-9]/.test(xml) || /<(\w+:)?AudioOutput/.test(xml)) caps.add("two_way_audio");
  return [...caps];
}

export async function probeCamera(xaddr: string, user: string, pass: string) {
  const xml = await soap(xaddr, `<GetCapabilities xmlns="http://www.onvif.org/ver10/device/wsdl"><Category>All</Category></GetCapabilities>`, user, pass);
  return { capabilities: capabilitiesFromXml(xml) };
}
