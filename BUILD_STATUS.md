# BUILD_STATUS

_Last updated: 2026-11-30 · Session 2 (brand redesign + connected households) · Commit: see `git log -1`_

Legend: ✅ implemented + automated tests pass · 🟡 implemented, **not yet verified on real devices/hardware** · 🟠 partial · ⛔ blocked (needs you / a third party) · ⬜ not started

## Verified in this session

- `pnpm -r typecheck` clean across all 16 workspace packages
- **159 tests passing**: 120 unit tests + 39 integration tests on real PostgreSQL 16 + PostGIS 3.4
- Session 2: the redesigned mobile screens were rendered from the real app code (web build at iPhone size) against the real API, camera gateway and a stand-in Home Bridge, and visually checked against the mockups
- `next build` production build succeeds; an HTTP smoke test (`scripts/smoke-test.mjs`) passes 16/16 checks against the built server + real DB
- Mobile: `tsc` clean; `expo export --platform android` produces a Hermes bundle; `expo prebuild` generates valid Android + iOS projects (permissions, background modes and the native module autolink)
- **Not done:** Gradle/Xcode compile, any physical device run, any real camera, Neon/Vercel deployment

## Phase status

| Phase | Area | Status | Notes |
|---|---|---|---|
| 1 | Monorepo, pnpm workspaces, TS config | ✅ | |
| 1 | Database schema (48 tables), migrations, PostGIS | ✅ | Applies cleanly to PostGIS; drizzle-kit quoting bug fixed via post-processor |
| 1 | Auth: argon2id, JWT + rotating refresh w/ reuse detection, MFA (TOTP), email verify, reset, lockout, session/device revoke | ✅ | Biometric unlock is device-side (expo-local-authentication) 🟡 |
| 1 | Field encryption (AES-256-GCM, key rotation ids) | ✅ | |
| 2 | Web companion (landing, auth, dashboard w/ map, settings, admin, compatibility, help, legal) | ✅ build / 🟡 UX | Not browser-tested by a human |
| 2 | Mobile foundation: 5 tabs, theme (light/dark, text size), states (loading/empty/offline/error/permission/unsupported) | 🟡 | Compiles + bundles; not run on device |
| 2 | Brand: original radar logo, icon/adaptive/splash PNGs | ✅ | |
| 3 | Circles, invites (single-use codes), roles, block, remove | ✅ | |
| 3 | Sharing permissions (precise/approximate/paused/expiry), history consent | ✅ | |
| 3 | Location ingest: accuracy/teleport filter, speed (device vs computed), motion, trips, history thinning | ✅ | |
| 3 | Geofences w/ hysteresis → arrival/departure notifications | ✅ | |
| 3 | Native background location (Android FGS, iOS Always), offline queue, adaptive sampling | 🟡 | Needs device testing (see docs/checklists) |
| 3 | Kotlin/Swift motion-activity module | 🟡 | Autolinks; never compiled |
| 4 | Valhalla routing client, polyline6, progress/off-route, reroute, voice | ✅ logic / 🟡 app | Requires `ROUTING_ENGINE_URL` (self-hosted) |
| 4 | Geocoding (Photon-compatible) | 🟠 | Requires `GEOCODER_URL`; no provider configured |
| 4 | Community road reports: TTL, dedupe, votes, confidence, abuse gates, moderation, driving guard | ✅ | |
| 4 | Traffic provider abstraction + WZDx parser | ✅ | No feed URL configured; no live flow data (by design) |
| 4 | Speed-limit display | ⬜ | Needs OSM maxspeed via Valhalla `trace_attributes`; not built |
| 4 | Gas/EV/parking POIs | ⬜ | Needs POI source (Overpass/self-hosted); not built |
| 5 | Camera compatibility registry (14 brands, honest statuses) | ✅ | Research date 2026-11-30 |
| 5 | Adapter interface + capability profiles; controls only when verified | ✅ | |
| 5 | ONVIF WS-Discovery + SOAP (WS-UsernameToken) | ✅ unit / 🟡 hardware | |
| 5 | Google Nest SDM adapter | 🟡 | Needs Device Access project; not wired to an OAuth UI yet 🟠 |
| 5 | Ring | ⛔ | Official Partner API exists but needs developer approval. Scaffold refuses to run |
| 5 | Arlo, Blink | ⛔ | No authorized API. Marked pending partnership |
| 5 | Live view: camera-gateway (signaling) + bridge go2rtc + RN WebRTC viewer | ✅ gateway tests / 🟡 end-to-end | TURN not provided |
| 6 | Home Bridge: pairing, config pull, ffmpeg recording, ffprobe capability verification, retention, storage reports, Docker | ✅ unit / 🟡 hardware | |
| 6 | Recording metadata + listing | ✅ | |
| 6 | Connected households (invite/accept/revoke), household privacy (pause all), per-camera sharing with granular permissions + duration | ✅ | Phone invites use the share sheet (SMS off) |
| 6 | Camera still frames via bridge → gateway (on demand, not stored) | ✅ tests / 🟡 hardware | Needs gateway + bridge running |
| 2 | Brand redesign to match mockups (logo, headers, cards, pills, banners, tab bar) | ✅ rendered & reviewed (web build) / 🟡 device | |
| 6 | Remote recording playback / download | ⬜ | Files stay on bridge; remote playback route not built |
| 6 | Detection (person/vehicle/animal/package) | 🟠 | Event pipeline + notifications exist; no on-bridge AI yet (Frigate integration planned) |
| 6 | Two-way audio, PTZ UI, night vision, detection zones UI | ⬜/🟠 | PTZ transport exists in adapter; no UI |
| 6 | Home automation rules CRUD + matcher | ✅ | Rule **execution engine** not wired to events yet 🟠 |
| 7 | SOS (countdown state machine, contacts, circle fan-out, email, resolve), check-ins + escalation, trip status logic | ✅ | |
| 7 | Experimental crash detection | 🟡 | Heuristic only; clearly labelled |
| 7 | Speed alerts | 🟠 | Logic exists (`speedAlert`); per-circle thresholds UI not built |
| 8 | Admin dashboard (aggregates, moderation, flags, audit, abuse/support queues) | ✅ API / 🟡 UI | Requires admin role + MFA session |
| 8 | Security: rate limiting, CSP/HSTS headers, UUID path validation, CSRF origin check, audit log | ✅ | Rate limiter is per-instance (see SECURITY.md) |
| 8 | Accessibility: roles/labels, contrast tests (WCAG AA), scalable text, haptics, visual SOS | ✅ tests / 🟡 screen-reader QA | |
| 9 | GitHub Actions (typecheck, tests w/ PostGIS, build, bundle, migration drift, audit, gitleaks) | ✅ written / ⬜ not run on GitHub | |
| 9 | Vercel config, cron; EAS profiles; Docker for bridge/routing | ✅ written / ⛔ needs your accounts | |
| — | Phone (SMS) registration | ⬜ | Off by default (costs per SMS) |
| — | Guardian-managed child accounts | 🟠 | Under-13 self sign-up blocked; guardian flow not built |
| — | Data export (JSON) / account deletion (14-day grace, hard delete) | ✅ | |

## External credentials / actions required (details in docs/BLOCKERS.md)

1. Neon project + `DATABASE_URL` → run `pnpm db:migrate && pnpm db:seed`
2. Vercel project (Pro for commercial use) + env vars
3. Secrets: `AUTH_JWT_SECRET`, `ENCRYPTION_KEY`, `CAMERA_GATEWAY_SECRET`, `REALTIME_PUBLISH_SECRET`, `CRON_SECRET`
4. Resend API key + verified sending domain
5. Expo account / EAS project id; Apple Developer ($99/yr); Google Play ($25 once)
6. A small VM for routing (Valhalla), camera-gateway, realtime, jobs
7. Map style provider (self-hosted Protomaps or a provider's free tier)
8. Manufacturer programs: Ring Developer, Google Device Access, Arlo partnership inquiry

## Continuation checkpoint (for the next session)

Start here: `pnpm install && pnpm typecheck && pnpm test`. Then, in priority order:
1. Device-test background location on Android + iOS using `docs/checklists/ANDROID_DEVICE_CHECKLIST.md`; fix issues.
2. Wire automation **execution**: call `automation.ruleMatches` from `ingestBridgeReport` and `processGeofences`, execute `notify`/`show_camera`/`set_privacy_mode` actions.
3. Nest OAuth flow (web route to start Google consent, callback storing encrypted tokens, list devices into `cameras`).
4. Remote recording playback: bridge serves signed, time-limited segment URLs through the gateway tunnel.
5. Speed limits via Valhalla `trace_attributes`; POI search for gas/EV/parking.
6. Frigate integration on the bridge for person/vehicle/package detection → `bridge/report` events.
7. Guardian-managed child accounts with verifiable parental consent.
