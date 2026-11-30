import Constants from "expo-constants";
const extra = (Constants.expoConfig?.extra ?? {}) as { apiUrl?: string; realtimeUrl?: string | null; mapStyleUrl?: string | null };
export const API_URL = (extra.apiUrl ?? "http://localhost:3000").replace(/\/$/, "");
export const REALTIME_URL = extra.realtimeUrl ?? null;
/** Must be a style you're licensed to use; never tile.openstreetmap.org. */
export const MAP_STYLE_URL = extra.mapStyleUrl ?? "https://demotiles.maplibre.org/style.json";
