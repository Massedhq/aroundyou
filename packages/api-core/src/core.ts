import { createHash } from "node:crypto";
import type { Db } from "@around-you/database";
import { tables as t } from "@around-you/database";
import type { z } from "zod";

export class AppError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}
export const notFound = (what = "Resource") => new AppError(404, "not_found", `${what} not found`);
export const forbidden = (msg = "You don't have access to this") => new AppError(403, "forbidden", msg);
export const badRequest = (msg: string, details?: unknown) => new AppError(400, "bad_request", msg, details);
export const unauthorized = (msg = "Sign in required") => new AppError(401, "unauthorized", msg);

export function parse<S extends z.ZodTypeAny>(schema: S, input: unknown): z.output<S> {
  const r = schema.safeParse(input);
  if (!r.success) throw new AppError(422, "validation_error", "Some fields are invalid", r.error.flatten());
  return r.data;
}

export interface AuthContext {
  userId: string;
  sessionId: string;
  roles: string[];
  mfa: boolean;
  deviceId?: string;
}

export interface Config {
  jwtSecret: string;
  encryptionKeys: Record<string, string>; // keyId -> base64 32B
  activeKeyId: string;
  appUrl: string;
  routingUrl: string | undefined;
  ipSalt: string;
}

export function configFromEnv(env = process.env): Config {
  const keys: Record<string, string> = {};
  if (env.ENCRYPTION_KEY) keys[env.ENCRYPTION_KEY_ID ?? "k1"] = env.ENCRYPTION_KEY;
  if (env.ENCRYPTION_KEY_PREVIOUS && env.ENCRYPTION_KEY_PREVIOUS_ID) keys[env.ENCRYPTION_KEY_PREVIOUS_ID] = env.ENCRYPTION_KEY_PREVIOUS;
  return {
    jwtSecret: env.AUTH_JWT_SECRET ?? "",
    encryptionKeys: keys,
    activeKeyId: env.ENCRYPTION_KEY_ID ?? "k1",
    appUrl: env.APP_URL ?? "http://localhost:3000",
    routingUrl: env.ROUTING_ENGINE_URL,
    ipSalt: env.IP_HASH_SALT ?? "dev-salt",
  };
}

export const hashIp = (ip: string | null | undefined, salt: string) => (ip ? createHash("sha256").update(salt + ip).digest("hex").slice(0, 32) : null);

export async function audit(db: Db, e: { actorId?: string | null; actorRole?: string; action: string; targetKind?: string; targetId?: string; ipHash?: string | null; metadata?: unknown }) {
  await db.insert(t.securityAuditLogs).values({
    actorId: e.actorId ?? null, actorRole: e.actorRole ?? null, action: e.action, targetKind: e.targetKind ?? null,
    targetId: e.targetId ?? null, ipHash: e.ipHash ?? null, metadata: (e.metadata ?? null) as never,
  });
}

/** Mailer abstraction: Resend in production, console in development. */
export interface Mailer { send(to: string, subject: string, text: string): Promise<void> }
export const consoleMailer: Mailer = { async send(to, subject, text) { console.info(`[mail] to=${to} subject=${subject}\n${text}`); } };
export function resendMailer(apiKey: string, from: string, fetchImpl: typeof fetch = fetch): Mailer {
  return {
    async send(to, subject, text) {
      const r = await fetchImpl("https://api.resend.com/emails", {
        method: "POST", headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
        body: JSON.stringify({ from, to, subject, text }),
      });
      if (!r.ok) throw new Error(`Email send failed: ${r.status}`);
    },
  };
}
export const mailerFromEnv = (env = process.env): Mailer =>
  env.RESEND_API_KEY ? resendMailer(env.RESEND_API_KEY, env.EMAIL_FROM ?? "Around You <no-reply@example.com>") : consoleMailer;
