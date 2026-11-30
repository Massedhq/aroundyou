# Changelog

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
