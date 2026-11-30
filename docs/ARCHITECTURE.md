# Architecture

```
 Phone (Expo/React Native)                     Browser (Next.js)
   │  HTTPS JSON (Bearer JWT)                     │
   ▼                                              ▼
 ┌───────────────────────── Vercel ─────────────────────────┐
 │  apps/web  /api/[...path]  → lib/routes.ts → api-core    │──── Neon Postgres + PostGIS
 │  (stateless, short requests, daily cron)                 │
 └──────────────┬──────────────────────┬────────────────────┘
                │ publish (secret)     │ live tickets (JWT, 60 s)
                ▼                      ▼
     services/realtime (WS)   services/camera-gateway (WebRTC signaling)
          ▲  per-user push            ▲ outbound WS (bridge auth)
          │                           │
        Phone                 services/home-bridge  ── RTSP/ONVIF ──► your cameras (LAN only)
                              (at home: go2rtc, ffmpeg recording, retention)
 services/background-jobs (check-ins every minute, deletions, retention, DOT feed sync)
 services/routing (Valhalla, OSM extracts)         Expo Push → FCM / APNs
```

## Why this shape
- **Vercel only runs short, stateless requests.** Anything persistent (WebSockets, video, routing, minute-level jobs) runs on a small VM or at the user's home. This follows the brief and keeps Vercel costs flat.
- **One API router** (`apps/web/lib/routes.ts`): ~95 routes in one function means fewer cold starts. The table doubles as documentation (`docs/API.md`).
- **All authorization lives in `packages/api-core`**, never in route handlers. The same functions back the web API, jobs and integration tests.
- **Pure domain engines** (`location-engine`, `navigation-engine`, `camera-engine`, `safety-engine`, `notifications`) contain no I/O. They're shared by mobile, server and bridge, and unit-tested.
- **Video never touches the cloud.** The bridge records locally; live view is peer-to-peer WebRTC. The gateway only relays SDP. Camera ports are never exposed.
- **Realtime is a hint channel.** Events say "something changed"; clients refetch through the authorized API. If realtime is down, apps poll.

## Data flow: a location update
1. The phone's background task (`apps/mobile/services/location-task.ts`) collects fixes at an adaptive rate (`planSampling`) and enqueues them (offline-safe queue).
2. `POST /api/locations` sends batches of up to 500 samples. The server filters accuracy and teleports, resolves speed (device vs computed), classifies motion and segments trips.
3. Writes: one UPSERT into `location_updates`, thinned inserts into `location_history`, and geofence transitions (with hysteresis) → notifications to circle members.
4. Readers call `GET /circles/:id/members`. `canViewLocation` enforces membership, sharing state, expiry and blocks, and coarsens to about 1 km for "approximate".

## Key decisions
| Decision | Choice | Why |
|---|---|---|
| Auth | Custom, on vetted primitives (argon2id via @node-rs/argon2, jose JWT, RFC 6238 TOTP) | No per-MAU fees; works the same on web/RN/Node; fully tested. Neon's managed auth (Better Auth) is a viable swap later. |
| Native | Expo SDK 58 dev builds + config plugins + a local Expo module (Kotlin/Swift) | Native capabilities without maintaining raw native projects |
| Maps | MapLibre (web + RN) | Open source; no per-load fees with a self-hosted or free-tier style |
| Routing | Valhalla | Open source, multi-modal, supports avoid tolls/highways and alternates |
| Live video | go2rtc on bridge + WebRTC | MIT-licensed, handles RTSP→WebRTC, low CPU |
| Push | Expo Push service → FCM/APNs | Free; one token type for both platforms |
