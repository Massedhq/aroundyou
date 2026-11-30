import { hash, verify } from "@node-rs/argon2";

/** argon2id, OWASP-recommended parameters (19 MiB, t=2, p=1). */
const OPTS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export const hashPassword = (pw: string) => hash(pw, OPTS);
export const verifyPassword = async (stored: string, pw: string) => {
  try {
    return await verify(stored, pw);
  } catch {
    return false;
  }
};

/** Constant-ish work for unknown emails to blunt user enumeration via timing. */
let dummy: Promise<string> | null = null;
export async function burnPasswordCheck(pw: string) {
  dummy ??= hashPassword("not-a-real-password-around-you");
  await verifyPassword(await dummy, pw);
}

/* ---------------- Login throttling ---------------- */

export interface LoginAttemptState { failures: number; lockedUntil: number | null }
export function onLoginFailure(s: LoginAttemptState, now = Date.now()): LoginAttemptState {
  const failures = s.failures + 1;
  const lock = failures >= 5 ? Math.min(2 ** (failures - 5) * 60_000, 60 * 60_000) : 0;
  return { failures, lockedUntil: lock ? now + lock : null };
}
export const isLocked = (s: LoginAttemptState, now = Date.now()) => s.lockedUntil !== null && s.lockedUntil > now;
