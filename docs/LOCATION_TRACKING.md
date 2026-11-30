# Location tracking

## Behaviour
| State | Sampling (from `planSampling`) |
|---|---|
| SOS active | 5 s, high accuracy |
| Navigating | 1 s / 3 m, best-for-navigation |
| Driving | 10 s / 50 m, high |
| Walking | 30 s / 25 m, balanced |
| Stationary | 5 min / 100 m, low |
| Battery < 15% and not charging | 3× interval, 2× distance, lower accuracy |

Motion comes from the OS activity recognizer (Kotlin/Swift `motion-activity` module) when available, otherwise from speed.

## Platform specifics
- **Android:** foreground service with a persistent "Sharing your location" notification (Android requires this). Needs `ACCESS_BACKGROUND_LOCATION` ("Allow all the time"), granted in Settings after the in-app explanation. Aggressive OEM battery savers (Samsung, Xiaomi, etc.) may still kill the service. The app shows status, and users should exempt it from battery optimization.
- **iOS:** "Always" authorization + `location` background mode. The blue status-bar indicator is shown. iOS may defer updates; significant-change monitoring continues at low power.
- **Force-quit / permission revoked:** tracking stops. The app never claims otherwise. Members then appear as **Last known**.

## Server processing
Accuracy filter (>150 m dropped), teleport filter (implied speed beyond 85 m/s after subtracting accuracy radii), ordering check, speed (device-reported if accurate, else computed when movement exceeds the combined error), motion classification, trip segmentation (≥7 m/s opens; 5 min idle closes), history thinning, geofence hysteresis (30 m band; fixes worse than the fence radius ignored).

## Freshness labels
**Live** ≤2 min · **Delayed** ≤60 min · **Low accuracy** >100 m · **Unavailable / last known** beyond that.

## Offline
Samples queue on the device (AsyncStorage, capped at 2,000 and thinned oldest-first) and flush in batches of 200 when the network returns. A batch is removed only after the server confirms it.

## Device testing
See `docs/checklists/ANDROID_DEVICE_CHECKLIST.md` and `IOS_DEVICE_CHECKLIST.md`.
