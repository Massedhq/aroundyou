import type { TokenStore } from "@around-you/api-client";
/** Browser build: tab-scoped sessionStorage (native uses Keychain/Keystore). */
const KEY = "ay.tokens.v1";
const read = () => { try { return JSON.parse(sessionStorage.getItem(KEY) ?? "null") as { accessToken: string; refreshToken: string } | null; } catch { return null; } };
export const secureTokens: TokenStore = {
  async getAccess() { return read()?.accessToken ?? null; },
  async getRefresh() { return read()?.refreshToken ?? null; },
  async set(t) { sessionStorage.setItem(KEY, JSON.stringify(t)); },
  async clear() { sessionStorage.removeItem(KEY); },
};
export const deviceIdStore = {
  get: async () => sessionStorage.getItem("ay.deviceId.v1"),
  set: async (id: string) => sessionStorage.setItem("ay.deviceId.v1", id),
  clear: async () => sessionStorage.removeItem("ay.deviceId.v1"),
};
