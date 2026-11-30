# API reference

Base URL: `https://<your-app>/api`. All responses: `{ ok: true, data }` or `{ ok: false, error: { code, message, details? } }`.

**Auth:** `Authorization: Bearer <accessToken>` (15-minute JWT). Refresh with `POST /auth/refresh { refreshToken }` — refresh tokens rotate on every use and reuse revokes the whole session family.

**Bridge auth:** `x-bridge-id: <uuid>` + `Authorization: Bridge <secret>`.

**Errors:** `400 bad_request`, `401 unauthorized|mfa_required|invalid_credentials`, `403 forbidden|privacy_mode`, `404 not_found` (also used for resources you can't access, to avoid revealing existence), `405`, `409`, `413`, `422 validation_error` (zod details), `429 rate_limited|locked`, `503 routing_unavailable|geocoder_unavailable|gateway_not_configured`.

Path params named `id`/`*Id` must be UUIDs. Default rate limit is 120 req/min per IP per route.

Generated from `apps/web/lib/routes.ts` — the route table is the source of truth; validation schemas live in `packages/shared-types` and `packages/api-core`.

## Health

| Method | Path | Auth | Rate/min | Implementation |
|---|---|---|---|---|
| GET | `/health` | public | 120 | inline |
| GET | `/health/db` | public | 10 | inline |

## Auth

| Method | Path | Auth | Rate/min | Implementation |
|---|---|---|---|---|
| POST | `/auth/register` | public | 5 | `auth.register` |
| POST | `/auth/login` | public | 10 | `auth.login` |
| POST | `/auth/refresh` | public | 30 | `auth.refresh` |
| POST | `/auth/logout` | user | 120 | `auth.logout` |
| POST | `/auth/verify-email` | public | 10 | `auth.verifyEmail` |
| POST | `/auth/resend-verification` | user | 3 | `account.me`, `auth.sendEmailVerification` |
| POST | `/auth/forgot-password` | public | 5 | `auth.forgotPassword` |
| POST | `/auth/reset-password` | public | 5 | `auth.resetPassword` |
| POST | `/auth/mfa/setup` | user | 5 | `auth.beginMfaSetup` |
| POST | `/auth/mfa/confirm` | user | 10 | `auth.confirmMfaSetup` |
| GET | `/auth/sessions` | user | 120 | `auth.listSessions` |
| DELETE | `/auth/sessions/:id` | user | 120 | `auth.revokeSession` |

## Account

| Method | Path | Auth | Rate/min | Implementation |
|---|---|---|---|---|
| GET | `/me` | user | 120 | `account.me` |
| PATCH | `/me` | user | 120 | `account.updateProfile` |
| GET | `/me/export` | user | 3 | `account.exportData` |
| POST | `/me/delete` | user | 3 | `account.requestDeletion` |
| POST | `/me/delete/cancel` | user | 120 | `account.cancelDeletion` |
| GET | `/devices` | user | 120 | `account.listDevices` |
| POST | `/devices/push-token` | user | 120 | `auth.registerPushToken` |
| DELETE | `/devices/:id` | user | 120 | `account.revokeDevice` |

## Circles

| Method | Path | Auth | Rate/min | Implementation |
|---|---|---|---|---|
| GET | `/circles` | user | 120 | `circles.listCircles` |
| POST | `/circles` | user | 20 | `circles.createCircle` |
| GET | `/circles/:id/members` | user | 240 | `circles.circleMembers` |
| POST | `/circles/:id/invites` | user | 20 | `circles.createInvite` |
| POST | `/invites/accept` | user | 10 | `circles.acceptInvite` |
| DELETE | `/circles/:id/members/:userId` | user | 120 | `circles.removeMember` |
| PUT | `/sharing` | user | 120 | `circles.setMySharing` |
| PUT | `/circles/:id/history-consent` | user | 120 | `circles.setHistoryConsent` |
| GET | `/circles/:id/members/:userId/history` | user | 120 | `circles.memberHistory` |
| POST | `/blocks/:userId` | user | 120 | `circles.blockUser` |

## Locations

| Method | Path | Auth | Rate/min | Implementation |
|---|---|---|---|---|
| POST | `/locations` | user | 240 | `locations.ingestLocations` |
| GET | `/trips` | user | 120 | `locations.myTrips` |
| GET | `/places` | user | 120 | `locations.listPlaces` |
| POST | `/places` | user | 120 | `locations.savePlace` |
| DELETE | `/places/:id` | user | 120 | `locations.deletePlace` |
| GET | `/circles/:id/geofences` | user | 120 | `locations.listGeofences` |
| POST | `/geofences` | user | 120 | `locations.createGeofence` |
| DELETE | `/geofences/:id` | user | 120 | `locations.deleteGeofence` |

## Drive

| Method | Path | Auth | Rate/min | Implementation |
|---|---|---|---|---|
| POST | `/routes` | user | 60 | `roads.route` |
| GET | `/reports` | user | 240 | `roads.nearbyReports` |
| POST | `/reports` | user | 20 | `roads.createRoadReport` |
| POST | `/reports/:id/vote` | user | 60 | `roads.voteReport` |
| GET | `/geocode` | user | 60 | `roads.geocode` |
| GET | `/traffic` | user | 120 | `roads.nearbyTraffic` |

## Cameras

| Method | Path | Auth | Rate/min | Implementation |
|---|---|---|---|---|
| GET | `/cameras/compatibility` | public | 120 | `cameras.compatibility` |
| GET | `/properties` | user | 120 | `cameras.listProperties` |
| POST | `/properties` | user | 120 | `cameras.createProperty` |
| GET | `/cameras` | user | 120 | `cameras.listCameras` |
| POST | `/cameras` | user | 20 | `cameras.addManualCamera` |
| PATCH | `/cameras/:id` | user | 120 | `cameras.updateCamera` |
| DELETE | `/cameras/:id` | user | 120 | `cameras.deleteCamera` |
| POST | `/cameras/:id/share` | user | 120 | `cameras.shareCamera` |
| DELETE | `/cameras/:id/share/:userId` | user | 120 | `cameras.revokeCameraShare` |
| POST | `/cameras/:id/live` | user | 90 | `cameras.createLiveTicket` |
| GET | `/cameras/:id/events` | user | 120 | `cameras.cameraEvents` |
| GET | `/cameras/:id/recordings` | user | 120 | `cameras.cameraRecordings` |

## Connected households & camera sharing

| Method | Path | Auth | Rate/min | Implementation |
|---|---|---|---|---|
| GET | `/households/homes` | user | 120 | `households.connectedHomes` |
| GET | `/households/privacy` | user | 120 | `households.privacyOverview` |
| PUT | `/households/pause` | user | 120 | `households.setSharingPaused` |
| POST | `/households/connections` | user | 10 | `households.createConnection` |
| POST | `/households/accept` | user | 10 | `households.acceptConnection` |
| POST | `/households/connections/:id/revoke` | user | 120 | `households.revokeConnection` |
| GET | `/cameras/:id/sharing` | user | 120 | `households.getCameraSharing` |
| PUT | `/cameras/:id/sharing` | user | 120 | `households.setCameraSharing` |

## Home bridge

| Method | Path | Auth | Rate/min | Implementation |
|---|---|---|---|---|
| GET | `/bridges` | user | 120 | `cameras.listBridges` |
| POST | `/bridges` | user | 10 | `cameras.startBridgePairing` |
| DELETE | `/bridges/:id` | user | 120 | `cameras.revokeBridge` |
| POST | `/bridge/pair` | public | 10 | `cameras.completeBridgePairing` |
| GET | `/bridge/whoami` | bridge | 120 | `cameras.authenticateBridge` |
| GET | `/bridge/config` | bridge | 60 | `cameras.authenticateBridge`, `cameras.bridgeConfig` |
| POST | `/bridge/report` | bridge | 600 | `cameras.authenticateBridge`, `cameras.ingestBridgeReport` |

## Automation

| Method | Path | Auth | Rate/min | Implementation |
|---|---|---|---|---|
| GET | `/automations` | user | 120 | `automation.listRules` |
| POST | `/automations` | user | 120 | `automation.createRule` |
| PATCH | `/automations/:id` | user | 120 | `automation.updateRule` |
| DELETE | `/automations/:id` | user | 120 | `automation.deleteRule` |

## Safety

| Method | Path | Auth | Rate/min | Implementation |
|---|---|---|---|---|
| GET | `/safety/contacts` | user | 120 | `safety.listContacts` |
| POST | `/safety/contacts` | user | 120 | `safety.addContact` |
| DELETE | `/safety/contacts/:id` | user | 120 | `safety.deleteContact` |
| POST | `/safety/sos` | user | 10 | `safety.activateSos` |
| POST | `/safety/sos/cancelled` | user | 120 | `safety.logCancelledSos` |
| POST | `/safety/sos/:id/resolve` | user | 120 | `safety.resolveSos` |
| GET | `/safety/sos` | user | 120 | `safety.sosHistory` |
| GET | `/safety/check-ins` | user | 120 | `safety.listCheckIns` |
| POST | `/safety/check-ins` | user | 120 | `safety.scheduleCheckIn` |
| POST | `/safety/check-ins/:id/complete` | user | 120 | `safety.completeCheckIn` |

## Notifications

| Method | Path | Auth | Rate/min | Implementation |
|---|---|---|---|---|
| GET | `/notifications` | user | 240 | `notifications.listNotifications` |
| POST | `/notifications/read` | user | 120 | `notifications.markRead` |
| PUT | `/notifications/preferences` | user | 120 | `notifications.setPreference` |
| PUT | `/notifications/quiet-hours` | user | 120 | `notifications.setQuietHours` |

## Support & abuse

| Method | Path | Auth | Rate/min | Implementation |
|---|---|---|---|---|
| POST | `/support` | optional | 5 | `admin.fileSupportRequest` |
| POST | `/abuse-reports` | user | 10 | `admin.fileAbuseReport` |

## Admin

| Method | Path | Auth | Rate/min | Implementation |
|---|---|---|---|---|
| GET | `/admin/overview` | user | 120 | `admin.overview` |
| GET | `/admin/users` | user | 120 | `admin.searchUsers` |
| PUT | `/admin/users/:userId/status` | user | 120 | `admin.setUserStatus` |
| GET | `/admin/reports/pending` | user | 120 | `admin.pendingReports` |
| POST | `/admin/reports/moderate` | user | 120 | `admin.moderate` |
| GET | `/admin/abuse` | user | 120 | `admin.abuseQueue` |
| GET | `/admin/support` | user | 120 | `admin.supportQueue` |
| GET | `/admin/flags` | user | 120 | `admin.listFlags` |
| PUT | `/admin/flags` | user | 120 | `admin.setFlag` |
| GET | `/admin/audit` | user | 120 | `admin.auditLog` |

## Cron (Vercel)

| Method | Path | Auth | Rate/min | Implementation |
|---|---|---|---|---|
| GET | `/cron/maintenance` | cron secret | 5 | `account.executeDueDeletions`, `account.purgeLocationHistory`, `safety.escalateMissedCheckIns` |

## Camera gateway (services/camera-gateway)

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/webrtc` | live ticket (Bearer, 60 s) | SDP offer in, SDP answer out (relayed to the Home Bridge) |
| GET | `/snapshot?camera=<id>` | live ticket | One JPEG frame grabbed on demand by the bridge; `Cache-Control: no-store`; never stored |
| GET | `/health` | public | |
