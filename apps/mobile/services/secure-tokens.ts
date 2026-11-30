import * as SecureStore from "expo-secure-store";
import type { TokenStore } from "@around-you/api-client";

/** Tokens live in the iOS Keychain / Android Keystore — never AsyncStorage. */
const KEY = "ay.tokens.v1";
const opts: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
let memo: { accessToken: string; refreshToken: string } | null | undefined;

async function read() {
  if (memo !== undefined) return memo;
  const raw = await SecureStore.getItemAsync(KEY, opts);
  memo = raw ? (JSON.parse(raw) as { accessToken: string; refreshToken: string }) : null;
  return memo;
}

export const secureTokens: TokenStore = {
  async getAccess() { return (await read())?.accessToken ?? null; },
  async getRefresh() { return (await read())?.refreshToken ?? null; },
  async set(t) { memo = t; await SecureStore.setItemAsync(KEY, JSON.stringify(t), opts); },
  async clear() { memo = null; await SecureStore.deleteItemAsync(KEY, opts); },
};

const DEVICE_KEY = "ay.deviceId.v1";
export const deviceIdStore = {
  get: () => SecureStore.getItemAsync(DEVICE_KEY, opts),
  set: (id: string) => SecureStore.setItemAsync(DEVICE_KEY, id, opts),
  clear: () => SecureStore.deleteItemAsync(DEVICE_KEY, opts),
};
