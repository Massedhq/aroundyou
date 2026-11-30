# Database

Neon PostgreSQL 16+ with **PostGIS** (`CREATE EXTENSION postgis` is the first statement of migration 0000). Schema: `packages/database/src/schema/index.ts` (Drizzle). 48 tables.

## Commands
```bash
pnpm db:generate   # after editing schema: drizzle-kit generate + PostGIS post-processor
pnpm db:migrate    # apply migrations to DATABASE_URL
pnpm db:seed       # reference data: camera manufacturers, feature flags (idempotent)
pnpm db:health     # connectivity + PostGIS version
```
> drizzle-kit quotes custom types (`"geography(Point,4326)"`), which Postgres rejects. `scripts/postprocess-migrations.mjs` fixes this automatically and CI fails if migrations drift from the schema.

## Table groups
- **Identity:** users, user_profiles, devices, auth_sessions, refresh_tokens, verification_tokens
- **Circles:** circles, circle_memberships, invitations (hashed codes), sharing_permissions (default `paused`), user_blocks
- **Location:** location_updates (1 row/user, UPSERT, GiST), location_history (thinned, BRIN on time), trips, saved_places, geofences, geofence_states, geofence_events
- **Safety:** emergency_contacts, sos_events, safety_check_ins
- **Roads:** road_reports (GiST), road_report_confirmations, traffic_events, abuse_reports
- **Cameras/home:** properties, camera_manufacturers, camera_models, cameras, camera_capabilities (only verified), camera_connections (`secrets_enc` AES-GCM), camera_access_permissions, camera_events, recordings (**metadata only**), storage_devices, home_bridges (hashed secret), automation_rules
- **Platform:** notification_preferences, quiet_hours, notifications, consent_records, security_audit_logs (append-only), data_deletion_requests, data_export_requests, feature_flags, support_requests

## Geospatial
`geography(Point,4326)` columns with GiST indexes. Helpers in `packages/database/src/geo-sql.ts` (`withinMeters`, `distanceTo`, `lat`, `lng`).

## Time-series & retention
- `location_updates` is O(users): constant size.
- `location_history` is thinned on write (`shouldPersistHistory`: ≥40 m, ≥35° heading change or ≥5 min). That's roughly 100–300 rows per active user per day. It's purged after `LOCATION_HISTORY_RETENTION_DAYS` (default 30) by the cron/jobs. Above ~5,000 active users, convert to monthly partitions (`PARTITION BY RANGE (recorded_at)`) and drop old partitions instead of `DELETE`.

## Tenant isolation
Every query in `api-core` is scoped by the authenticated user, plus a membership/grant check. Integration tests (`tests/integration/api.test.ts › cross-account data isolation`) assert that a second account can't read or modify another account's places, cameras, sessions, history, sharing, contacts or notifications. Postgres row-level security is a recommended defence-in-depth addition (BLOCKERS.md).

## Backup & recovery (Neon)
- Neon keeps point-in-time history (window depends on plan). Restore via Console → Branches → *Restore* or create a branch at a timestamp.
- Before every production migration: `neon branches create --name pre-migrate-$(date +%F)`.
- Monthly: `pg_dump --format=custom $DATABASE_URL > aroundyou-$(date +%F).dump` to off-site storage (encrypted).
- Recovery drill quarterly: restore the latest dump into a branch, run `pnpm db:health` and `scripts/smoke-test.mjs`.

## Usage monitoring
`GET /api/admin/overview` reports DB size. The Neon Console shows CU-hours and storage. Alert at 80% of plan limits.
