import * as Battery from "expo-battery";
import * as Location from "expo-location";
import * as TaskManager from "expo-task-manager";
import { planSampling } from "@around-you/location-engine";
import type { LocationSample, MotionState } from "@around-you/shared-types";
import { api } from "./api";
import { locationQueue } from "./location-queue";
import { deviceIdStore } from "./secure-tokens";

/**
 * Background location engine.
 *  - Android: foreground service with a persistent, visible notification (required by Android).
 *  - iOS: "Always" permission + background mode; shows the blue location indicator.
 * Tracking stops if the user force-quits (iOS) / force-stops (Android) or revokes
 * permission — the app says so instead of promising otherwise.
 */
export const LOCATION_TASK = "ay-background-location";
let currentMotion: MotionState = "unknown";
export const setMotionHint = (m: MotionState) => { currentMotion = m; };

TaskManager.defineTask(LOCATION_TASK, async ({ data, error }) => {
  if (error) return;
  const { locations } = (data ?? {}) as { locations?: Location.LocationObject[] };
  if (!locations?.length) return;
  const [level, state] = await Promise.all([Battery.getBatteryLevelAsync().catch(() => -1), Battery.getBatteryStateAsync().catch(() => Battery.BatteryState.UNKNOWN)]);
  for (const l of locations) {
    const s: LocationSample = {
      lat: l.coords.latitude, lng: l.coords.longitude, accuracy: l.coords.accuracy ?? 9999,
      speed: l.coords.speed !== null && l.coords.speed >= 0 ? l.coords.speed : null,
      heading: l.coords.heading !== null && l.coords.heading >= 0 ? l.coords.heading : null,
      altitude: l.coords.altitude, recordedAt: new Date(l.timestamp).toISOString(),
      battery: level >= 0 ? level : null, isCharging: state === Battery.BatteryState.CHARGING || state === Battery.BatteryState.FULL,
      motion: currentMotion,
    };
    await locationQueue.enqueue(s);
  }
  await flushQueue();
});

export async function flushQueue() {
  const deviceId = await deviceIdStore.get();
  if (!deviceId) return 0;
  try {
    return await locationQueue.flush((batch) => api.post("/api/locations", { deviceId, samples: batch }), 200);
  } catch { return 0; } // offline — samples stay queued and sync later
}

export type TrackingStatus = "on" | "off" | "needs_always_permission" | "denied" | "services_off";

export async function trackingStatus(): Promise<TrackingStatus> {
  if (!(await Location.hasServicesEnabledAsync())) return "services_off";
  const fg = await Location.getForegroundPermissionsAsync();
  if (fg.status !== "granted") return "denied";
  const bg = await Location.getBackgroundPermissionsAsync();
  if (bg.status !== "granted") return "needs_always_permission";
  return (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) ? "on" : "off";
}

export async function startTracking(opts: { navigating?: boolean; sosActive?: boolean } = {}) {
  const battery = await Battery.getBatteryLevelAsync().catch(() => null);
  const charging = (await Battery.getBatteryStateAsync().catch(() => 0)) === Battery.BatteryState.CHARGING;
  const plan = planSampling({ motion: currentMotion, battery, isCharging: charging, navigating: !!opts.navigating, sosActive: !!opts.sosActive });
  await Location.startLocationUpdatesAsync(LOCATION_TASK, {
    accuracy: plan.accuracy === "high" ? Location.Accuracy.BestForNavigation : plan.accuracy === "balanced" ? Location.Accuracy.Balanced : Location.Accuracy.Low,
    timeInterval: plan.intervalMs,
    distanceInterval: plan.distanceFilterM,
    deferredUpdatesInterval: plan.intervalMs,
    pausesUpdatesAutomatically: false,
    activityType: Location.ActivityType.Other,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: "Sharing your location",
      notificationBody: "Around You is sharing your location with your circle. Open the app to pause.",
      notificationColor: "#D8F46A",
      killServiceOnDestroy: false,
    },
  });
}

export async function stopTracking() {
  if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) await Location.stopLocationUpdatesAsync(LOCATION_TASK);
}
