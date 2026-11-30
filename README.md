# around you.

**Everything that matters. All around you.**

Around You is a native-first family connectivity, navigation, camera and personal-safety platform. It's built from open-source parts so families can drop some of the subscriptions they pay for today.

| | |
|---|---|
| **Mobile** | React Native + Expo SDK 58 (custom dev builds), Expo Router, Kotlin/Swift native module |
| **Web** | Next.js 15 companion app + API (Vercel) |
| **Database** | Neon PostgreSQL + PostGIS, Drizzle ORM |
| **Services** | Home Bridge (local recording/discovery), camera gateway (WebRTC signaling), realtime hub, background jobs, Valhalla routing |
| **Maps** | MapLibre + OpenStreetMap data (style URL you are licensed to use) |

> **Status:** Phase 1–9 foundations are implemented and tested in CI-equivalent conditions. Nothing has run on a physical phone or a real camera yet. See **[BUILD_STATUS.md](BUILD_STATUS.md)** for what's done, untested and blocked before you rely on any feature.

## Quick start (local)

Requirements: Node 22, pnpm 9 (`corepack enable`), Docker (for local Postgres/PostGIS) or a Neon database.

```bash
pnpm install
cp .env.example .env            # fill in DATABASE_URL, AUTH_JWT_SECRET, ENCRYPTION_KEY
pnpm db:migrate                 # applies packages/database/migrations
pnpm db:seed                    # camera manufacturers + feature flags
pnpm dev:web                    # http://localhost:3000
```

Local database with Docker instead of Neon:

```bash
docker run -d --name ay-pg -p 5432:5432 -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=aroundyou postgis/postgis:16-3.4
# .env → DATABASE_URL=postgres://postgres:postgres@localhost:5432/aroundyou  DATABASE_DRIVER=pg
```

Mobile (needs a development build — Expo Go can't load the native modules):

```bash
cd apps/mobile
npx expo run:android            # Android Studio + device/emulator
npx expo run:ios                # macOS + Xcode
# or cloud builds: eas build --profile development
```

## Tests

```bash
pnpm test                                   # 117 unit tests (no DB needed)
TEST_DATABASE_URL=postgres://... pnpm test  # + 32 integration tests against PostGIS (drops that DB's public schema!)
node scripts/smoke-test.mjs https://your-deployment   # end-to-end HTTP checks
```

## Repository map

```
apps/mobile          Native app (Expo Router screens, services, native-modules/motion-activity)
apps/web             Next.js web companion + /api/* (single router, lib/routes.ts)
packages/api-core    All server business logic + authorization (used by web API & jobs)
packages/database    Drizzle schema, migrations, Neon/pg clients
packages/*-engine    Pure, tested domain logic (location, navigation, camera, safety)
packages/authentication, notifications, api-client, shared-types, ui
services/home-bridge Runs at home: ONVIF discovery, ffmpeg recording, retention, go2rtc
services/camera-gateway, realtime, background-jobs, routing
docs/                Architecture, API, security, costs, setup and checklists
```

## Documentation

[ARCHITECTURE](docs/ARCHITECTURE.md) · [DATABASE](docs/DATABASE.md) · [API](docs/API.md) · [SECURITY](docs/SECURITY.md) · [CAMERA_COMPATIBILITY](docs/CAMERA_COMPATIBILITY.md) · [CAMERA_ADAPTER_GUIDE](docs/CAMERA_ADAPTER_GUIDE.md) · [HOME_BRIDGE_SETUP](docs/HOME_BRIDGE_SETUP.md) · [LOCATION_TRACKING](docs/LOCATION_TRACKING.md) · [TRAFFIC_DATA_SOURCES](docs/TRAFFIC_DATA_SOURCES.md) · [DEPLOYMENT](docs/DEPLOYMENT.md) · [MOBILE_BUILD](docs/MOBILE_BUILD.md) · [TESTING](docs/TESTING.md) · [COSTS](docs/COSTS.md) · [BLOCKERS](docs/BLOCKERS.md) · [CHANGELOG](CHANGELOG.md) · Legal drafts in [docs/legal](docs/legal)

## Principles baked into the code

- Nobody can turn on someone else's location sharing; sharing starts **paused**.
- Admins have **no** permission to view camera feeds or precise location history.
- Camera integrations are only marked available when an **authorized** method exists. No reverse-engineered logins.
- Police reports are labelled **community observations**, never live law-enforcement tracking.
- Routes say **typical speeds** unless a licensed live-traffic source is connected.
- SOS **never** contacts dispatch automatically. Crash detection is **experimental**.
