"use client";
import { AroundYouClient, type TokenStore } from "@around-you/api-client";

/**
 * Web token storage: sessionStorage (cleared when the tab closes). The
 * strict CSP limits XSS exposure. The native apps use the OS keychain /
 * keystore instead (see apps/mobile/services/secure-tokens.ts).
 */
const KEY = "ay.tokens";
const store: TokenStore = {
  async getAccess() { return read()?.accessToken ?? null; },
  async getRefresh() { return read()?.refreshToken ?? null; },
  async set(t) { sessionStorage.setItem(KEY, JSON.stringify(t)); },
  async clear() { sessionStorage.removeItem(KEY); },
};
function read(): { accessToken: string; refreshToken: string } | null {
  if (typeof window === "undefined") return null;
  try { return JSON.parse(sessionStorage.getItem(KEY) ?? "null"); } catch { return null; }
}

export const api = new AroundYouClient("", store, (...a) => fetch(...a), () => {
  if (typeof window !== "undefined" && !location.pathname.startsWith("/login")) location.href = "/login";
});
export const tokens = store;
export const isSignedIn = () => !!read();
