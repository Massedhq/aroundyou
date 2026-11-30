import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** Bridge credentials live only on this machine (file mode 600). */
export interface BridgeState { bridgeId: string; bridgeSecret: string; apiUrl: string }

export const DATA_DIR = process.env.BRIDGE_DATA_DIR ?? join(process.cwd(), "data");
const STATE = join(DATA_DIR, "bridge.json");

export function loadState(): BridgeState | null {
  if (!existsSync(STATE)) return null;
  return JSON.parse(readFileSync(STATE, "utf8")) as BridgeState;
}
export function saveState(s: BridgeState) {
  mkdirSync(dirname(STATE), { recursive: true });
  writeFileSync(STATE, JSON.stringify(s, null, 2), { mode: 0o600 });
  try { chmodSync(STATE, 0o600); } catch { /* windows */ }
}
