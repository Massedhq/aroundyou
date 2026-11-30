# Blockers & things only you can do

| # | Blocker | What I need from you | Unblocks |
|---|---|---|---|
| 1 | No database credentials | Create a Neon project; put the connection strings in `.env` (local) and Vercel (prod). Run `pnpm db:migrate && pnpm db:seed`. | Everything server-side |
| 2 | No Vercel project | Import the repo (root dir `apps/web`); add env vars; choose **Pro** for commercial use | Web + API hosting |
| 3 | No GitHub remote | `gh repo create around-you --private --source . --push` | CI, collaboration |
| 4 | Email sending | Resend account + verify your domain; set `RESEND_API_KEY`, `EMAIL_FROM` | Verification, reset, SOS email |
| 5 | Mobile builds | Expo account (`eas init`), Apple Developer ($99/yr), Google Play ($25) | Installing on phones, stores |
| 6 | Push | FCM service account + APNs key via `eas credentials`; set `PUSH_ENABLED=true`, `EXPO_ACCESS_TOKEN` | Push notifications |
| 7 | Always-on services | A small VM + DNS for realtime, gateway, routing, jobs | Live updates, remote live view, routing, minute-level check-ins |
| 8 | Map style | Choose self-hosted Protomaps or a provider; set the style URLs | Production maps (demo style is low-detail) |
| 9 | Geocoder | Self-host Photon (or a licensed provider); set `GEOCODER_URL` | Address search |
| 10 | Arlo | Contact Arlo's partner program; no authorized API today | Arlo integration |
| 11 | Ring | Apply to the Ring Developer Portal / Appstore certification | Ring integration |
| 12 | Nest | Register a Google Device Access project (one-time fee) + OAuth client | Nest integration |
| 13 | Hardware testing | Android + iPhone + at least one ONVIF camera (e.g. Reolink or Tapo, ~$30–60) on your LAN | Moving 🟡 items to ✅ |
| 14 | Legal review | Counsel review of `docs/legal/*` and COPPA/state privacy obligations | Public launch |
| 15 | Child accounts | Decide on a verifiable parental consent method (COPPA) | Under-13 users |

Decisions I made for you (change any time): custom auth on vetted primitives; Expo Push; Resend for email; Valhalla + Photon; 14-day account-deletion grace; 30-day location-history retention; sharing paused by default; approximate sharing = 2-decimal grid (~1.1 km).
