import { requireOptionalNativeModule, type EventSubscription } from "expo-modules-core";
import type { MotionState } from "@around-you/shared-types";

/**
 * OS activity recognition (Android Activity Recognition Transition API /
 * iOS CoreMotion CMMotionActivityManager). Lets the location engine know
 * "driving" vs "walking" without burning GPS. Optional: if the native module
 * isn't compiled in (e.g. Expo Go, web), callers fall back to speed-based detection.
 */
type NativeModule = {
  isAvailable(): boolean;
  start(): Promise<boolean>;
  stop(): void;
  addListener(event: "onActivity", cb: (e: { activity: MotionState; confidence: "low" | "medium" | "high" }) => void): EventSubscription;
};
const Native = requireOptionalNativeModule<NativeModule>("MotionActivity");

export const motionActivityAvailable = () => !!Native?.isAvailable();
export async function startMotionActivity(cb: (s: MotionState) => void): Promise<() => void> {
  if (!Native?.isAvailable()) return () => {};
  const sub = Native.addListener("onActivity", (e) => { if (e.confidence !== "low") cb(e.activity); });
  await Native.start();
  return () => { sub.remove(); Native.stop(); };
}
