# Testing

| Suite | Command | Count | Needs |
|---|---|---|---|
| Unit (engines, auth, notifications, api-client, UI contrast, router, services) | `pnpm test` | 117 | nothing |
| Integration (api-core on real Postgres + PostGIS) | `TEST_DATABASE_URL=… pnpm test` | 32 | disposable DB (**public schema is dropped**) |
| HTTP smoke test (built server or deployment) | `node scripts/smoke-test.mjs <url>` | 16 checks | running app + DB |
| Typecheck (all 16 packages incl. mobile) | `pnpm typecheck` | — | — |
| Mobile JS bundle | `cd apps/mobile && npx expo export --platform android` | — | — |

## Required coverage → where it's tested
| Requirement | Tests |
|---|---|
| Registration & authentication | `authentication.test.ts`, integration › registration & authentication |
| Circle invitations | integration › circles |
| Location sharing permissions | `authentication.test.ts` › policy, integration › sharing |
| Location update processing | `location-engine.test.ts`, integration › location processing |
| Driving speed calculations | `location-engine.test.ts` › speed |
| Geofence notifications | `location-engine.test.ts` › geofences, integration › arrive/leave |
| Route requests | `navigation-engine.test.ts` › routing |
| Road reporting | `navigation-engine.test.ts`, integration › road reporting |
| Camera discovery | `camera-engine.test.ts` › ONVIF, `bridge.test.ts` |
| Camera adapter capabilities | `camera-engine.test.ts` › capability profiles/adapters |
| Camera access authorization | `camera-engine.test.ts` › access, integration › cameras |
| Recording metadata | integration › bridge reports recordings, `bridge.test.ts` › retention |
| Home bridge authentication | integration › pairs a bridge / revoked bridge, `gateway.test.ts` |
| Emergency alerts | `safety-engine.test.ts`, integration › emergency alerts |
| Notification delivery | `notifications.test.ts`, integration › muting, `hub.test.ts` |
| Account deletion | integration › data export & account deletion |
| Cross-account data isolation | integration › cross-account data isolation |

Mock data appears only inside test files (fake `fetch`, throwaway accounts). `pnpm db:seed` inserts reference data only; demo data is gated behind `SEED_DEMO_DATA=true` + non-production.

Real-device and hardware checklists: `docs/checklists/`.
