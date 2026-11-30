import { Accelerometer } from "expo-sensors";
import { AppState } from "react-native";
import { isPotentialCrash, CRASH_DETECTION_LABEL } from "@around-you/safety-engine";

/**
 * EXPERIMENTAL potential-crash detection. Off by default; only runs while
 * driving and the app is active/foreground-serviced. Not validated on
 * real crashes. Triggers a 30-second cancellable countdown — never dials anyone.
 */
export { CRASH_DETECTION_LABEL };

export function startCrashMonitor(getSpeedMps: () => number | null, onPotentialCrash: () => void) {
  let peakG = 0, peakAt = 0, speedBefore: number | null = null, lastSpeed: number | null = null;
  let stillSince = 0, handled = false;
  Accelerometer.setUpdateInterval(50);
  const sub = Accelerometer.addListener(({ x, y, z }) => {
    const g = Math.abs(Math.sqrt(x * x + y * y + z * z) - 1); // remove gravity (expo reports in g)
    const now = Date.now();
    if (g > peakG && g > 2.5) { peakG = g; peakAt = now; speedBefore = lastSpeed; }
    if (g < 0.05) { if (!stillSince) stillSince = now; } else stillSince = 0;
    if (peakAt && now - peakAt > 12_000) {
      const window = { peakG, speedBeforeMps: speedBefore, speedAfterMps: getSpeedMps(), stillSeconds: stillSince ? (now - stillSince) / 1000 : 0, phoneHandled: handled };
      if (isPotentialCrash(window)) onPotentialCrash();
      peakG = 0; peakAt = 0;
    }
  });
  const speedTimer = setInterval(() => { lastSpeed = getSpeedMps(); }, 1000);
  const appSub = AppState.addEventListener("change", (s) => { handled = s === "active"; });
  return () => { sub.remove(); clearInterval(speedTimer); appSub.remove(); };
}
