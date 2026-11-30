# Changelog

## 0.2.2 — 2026-11-30
### Fixed
- `pnpm db:migrate`, `db:seed` and `db:health` now read the `.env` at the repo root (they previously only saw shell variables and stopped with "DATABASE_URL not set")
- The web app (`pnpm dev:web`) now loads the root `.env` too
- Migrations run over a direct node-postgres connection and resolve the migrations folder correctly on Windows
- Seed uses the configured `DATABASE_DRIVER` instead of always using Neon HTTP

## 0.2.1 — 2026-11-30
### Fixed
- Windows setup no longer needs administrator rights: pnpm installs to your user folder instead of `corepack enable` (which fails with EPERM when Node is in Program Files)

## 0.2.0 — 2026-11-30 (brand redesign + connected households)
### Changed
- Mobile app redesigned to match the official mockups: midnight brand header with the Around You logo and lime wave, light content area with rounded white cards, lime call-to-action buttons, "Live" pills, green status banners, branded tab bar, light/dark support
- Official logo used for the app icon, Android adaptive icon, splash screen, in-app headers (dark and light variants) and the web app
- Settings now follows the "Main navigation" list design; Welcome screen shows the full logo
### Added
- **Connected homes** (Cameras tab): your cameras + households that share with you, with real still frames from each camera
- **Household privacy**: pause all shared camera access, connected households with status, revoke access
- **Connect another household**: invite by email (sends the code) or phone (share sheet; SMS not enabled), or join with a code
- **Per-camera sharing settings**: only me / everyone in my family circle / selected members; granular permissions (live, recordings, two-way audio, motion alerts, download); duration (1 h, 24 h, 7 days, until off); auto-save
- Camera snapshots relayed from the Home Bridge through the camera gateway on demand (no cloud image storage)
- Database migration 0001 (household_connections; granular grant permissions; camera share settings; account-wide sharing pause)
- 10 new automated tests (granular permissions, pause-all, households, snapshot relay)
### Fixed
- Snapshot tiles could show the wrong camera's image from the HTTP cache (found in preview; gateway now sends `no-store`, client URLs are per camera)

## 0.1.0 — 2026-11-30 (initial build)
### Added
- Monorepo (pnpm): mobile (Expo SDK 58), web (Next.js 15), 11 shared packages, 5 services
- PostgreSQL/PostGIS schema (48 tables) + migrations; Neon/pg drivers; seed and health scripts
- Auth: argon2id, rotating refresh tokens with reuse detection, TOTP MFA, email verification, password reset, lockout, session/device revocation, data export, account deletion
- People: circles, invites, roles, sharing (precise/approximate/paused/expiring), history consent, background location engine, offline queue, trips, geofences
- Drive: Valhalla routing, turn-by-turn with voice + reroute, community reports (dedupe/votes/confidence/moderation), WZDx traffic provider, geocoding hook
- Cameras: honest compatibility registry (14 brands), adapter interface, Nest SDM adapter, ONVIF discovery/SOAP, Home Bridge (recording, retention, verification), camera gateway, WebRTC live view, sharing, privacy mode, automations CRUD
- Safety: SOS with countdown, contacts, circle/email fan-out, check-ins + escalation, experimental crash detection
- Admin dashboard (aggregates only), audit log, feature flags, moderation
- CI (typecheck, tests with PostGIS, build, mobile bundle, migration drift, audit, gitleaks), EAS profiles, Vercel config
- Documentation set and legal drafts
### Fixed during build
- drizzle-kit quoting of PostGIS types (post-processor)
- Query-string coordinates not coerced on `/reports` and `/traffic`
- Dark-mode SOS button contrast (WCAG AA)
- Home Bridge no longer reports capabilities from a port check alone
