import AsyncStorage from "@react-native-async-storage/async-storage";
import { OfflineLocationQueue, type QueueStorage } from "@around-you/location-engine";

/** Location samples captured offline. Coordinates only — no tokens. Cleared on sign-out. */
const KEY = "ay.locationQueue.v1";
const storage: QueueStorage = {
  async load() { return JSON.parse((await AsyncStorage.getItem(KEY)) ?? "[]"); },
  async save(s) { await AsyncStorage.setItem(KEY, JSON.stringify(s)); },
};
export const locationQueue = new OfflineLocationQueue(storage, 2000);
export const clearLocationQueue = () => AsyncStorage.removeItem(KEY);
