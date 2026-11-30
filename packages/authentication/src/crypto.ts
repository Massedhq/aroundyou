import { createHash, createHmac, randomBytes, timingSafeEqual, createCipheriv, createDecipheriv } from "node:crypto";

export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");
export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/* ---------------- TOTP (RFC 6238) ---------------- */

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32Encode(buf: Buffer): string {
  let bits = 0, value = 0, out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
export function base32Decode(s: string): Buffer {
  const clean = s.replace(/=+$/, "").toUpperCase();
  let bits = 0, value = 0;
  const out: number[] = [];
  for (const c of clean) {
    const i = B32.indexOf(c);
    if (i < 0) throw new Error("invalid base32");
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function totp(secretB32: string, time = Date.now(), step = 30, digits = 6): string {
  const counter = Math.floor(time / 1000 / step);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = createHmac("sha1", base32Decode(secretB32)).update(msg).digest();
  const off = h[h.length - 1]! & 0xf;
  const code = ((h.readUInt32BE(off) & 0x7fffffff) % 10 ** digits).toString();
  return code.padStart(digits, "0");
}

/** Accepts ±1 step drift. Returns the matched step so callers can block replay. */
export function verifyTotp(secretB32: string, code: string, time = Date.now(), lastUsedStep?: number): { ok: boolean; step?: number } {
  const base = Math.floor(time / 1000 / 30);
  for (const d of [0, -1, 1]) {
    const step = base + d;
    if (lastUsedStep !== undefined && step <= lastUsedStep) continue;
    if (safeEqual(totp(secretB32, step * 30_000), code)) return { ok: true, step };
  }
  return { ok: false };
}

export const newTotpSecret = () => base32Encode(randomBytes(20));
export const otpauthUri = (secret: string, account: string) =>
  `otpauth://totp/${encodeURIComponent("Around You")}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent("Around You")}`;

/* ---------------- Field encryption (AES-256-GCM) ----------------
 * Used for camera credentials, OAuth tokens, TOTP secrets.
 * Key: 32 bytes base64 in ENCRYPTION_KEY. Key id prefix enables rotation.
 */
export function encryptField(plaintext: string, keyB64: string, keyId = "k1"): string {
  const key = Buffer.from(keyB64, "base64");
  if (key.length !== 32) throw new Error("ENCRYPTION_KEY must be 32 bytes (base64)");
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const enc = Buffer.concat([c.update(plaintext, "utf8"), c.final()]);
  return [keyId, iv.toString("base64url"), c.getAuthTag().toString("base64url"), enc.toString("base64url")].join(".");
}
export function decryptField(payload: string, keys: Record<string, string>): string {
  const [keyId, iv, tag, data] = payload.split(".");
  const keyB64 = keys[keyId ?? ""];
  if (!keyB64 || !iv || !tag || !data) throw new Error("Unknown key or malformed ciphertext");
  const d = createDecipheriv("aes-256-gcm", Buffer.from(keyB64, "base64"), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(data, "base64url")), d.final()]).toString("utf8");
}
