# Camera compatibility

Source of truth: `packages/camera-engine/src/registry.ts` (also shown in-app and at `/compatibility`). **Research date: 2026-11-30.** Statuses:

- **Supported:** implemented and validated on real hardware. _(No brand has this yet.)_
- **Implemented, untested:** adapter written against official docs; awaiting credentials or hardware.
- **Via standard:** works when the specific model exposes ONVIF/RTSP to the Home Bridge.
- **Pending partnership:** no authorized third-party method. We won't reverse-engineer or ask for passwords.

| Brand | Status | Authorized method | Notes |
|---|---|---|---|
| **Arlo** | Pending partnership | None public | No public third-party camera API, and RTSP/ONVIF isn't officially supported. Integrations run through Arlo's own partners (SmartThings, Google Home, Alexa, IFTTT). SmartHub/base station local storage (microSD/USB) records without a cloud plan on supported models. **Action: contact Arlo partnerships.** Community libraries that reverse-engineer Arlo's cloud exist; we deliberately don't use them. |
| **Ring** | Pending (developer approval) | Ring Partner API (OAuth 2.0, Ring Appstore, 2026) | Requires Around You to be a certified Ring Appstore developer, and the customer to have a compatible Ring subscription. E2EE devices are excluded. Adapter scaffold refuses to run until enabled. |
| **Google Nest** | Implemented, untested | Smart Device Management API (Device Access) | Google charges a one-time Device Access registration fee. WebRTC live view (5-min sessions, extendable on wired cameras); motion/person/doorbell events via Pub/Sub. No recording download API. |
| **Blink** | Pending partnership | None | Sync Module 2 + USB stores clips locally within the Blink app. |
| **Wyze** | Via standard (select models) | Official RTSP firmware where offered | Verify per model/firmware. |
| **Eufy** | Via standard (select models) | RTSP/NAS option in the Eufy app | |
| **Reolink** | Via standard | ONVIF + RTSP, NVRs | Wired models best; most battery models lack RTSP. |
| **TP-Link Tapo** | Via standard | ONVIF + RTSP after creating a "Camera Account" | |
| **Lorex, Hikvision, Dahua, Amcrest, Foscam** | Via standard | ONVIF Profile S / RTSP, NVR/DVR | Cloud-only consumer models may not expose RTSP. |
| **Other ONVIF/RTSP** | Via standard | ONVIF discovery or manual URL | |

## What each camera actually gets
The Home Bridge reports capabilities only after verifying them:
- `ffprobe` decodes video → live_view, snapshot, continuous_recording, playback, download
- ONVIF `GetCapabilities` declares PTZ / events / audio output → ptz, motion_events, two_way_audio

The app shows only verified controls (`visibleControls`). Live video never implies audio, recording or motion events.

## When you still need hardware or a subscription
- **Always-on computer/NAS** for subscription-free recording (the phone doesn't record).
- **Cloud-only cameras** (Arlo, Ring, Blink, many Nest models) can't stream to your storage. Recording stays with the manufacturer's plan or their own local hub.
- **Battery cameras** sleep to save power and rarely offer RTSP.

## Sharing with family and connected households
Owners choose per camera: **only me**, **everyone in my family circle**, or **selected members** (circle members and connected households). Permissions are granular: watch live, watch recordings, two-way audio, motion alerts, download. Sharing can expire after 1 hour, 24 hours or 7 days. **Pause all shared camera access** blocks every grantee at once without touching the owner's own access. Revoking a household ends the connection and removes all grants between the two homes immediately.
