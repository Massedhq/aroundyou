# Operating costs (estimates)

_Prices checked 2026-11-30 from vendor pricing pages; they change, so re-verify before budgeting. All figures USD/month unless noted. Nothing here is purchased or activated automatically._

## Free during development
| Service | Free allowance (as of research date) |
|---|---|
| Neon Free | Per project: 100 CU-hours/month, 1 GB storage, scale-to-zero after 5 min. Compute suspends at the limit (no surprise bills). |
| Vercel Hobby | 1M function invocations, 4 h active CPU, 100 GB transfer. **Personal/non-commercial only.** |
| GitHub | Private repos + Actions minutes on the free plan |
| Expo / EAS | Free tier with a monthly build allowance; Expo Push service is free |
| Resend | Free tier (a few thousand emails/month) |
| MapLibre, OSM data, Valhalla, go2rtc, ffmpeg | Open source |
| Home Bridge | Runs on the user's own hardware |

## Required for a public launch
| Item | Cost |
|---|---|
| Vercel Pro (commercial use) | $20/seat/month incl. usage credit, then usage (functions ≈ $0.60/M invocations + active CPU) |
| Neon Launch | $0.106 per CU-hour + $0.35 per GB-month, no minimum |
| VM for realtime + gateway + jobs + routing | ≈ $8–15 (2–4 vCPU / 8 GB, e.g. Hetzner) |
| Apple Developer Program | $99/year |
| Google Play | $25 one-time |
| Domain | ≈ $12–20/year |

## Optional
| Item | When | Cost |
|---|---|---|
| TURN relay for live view on strict networks | If many users fail to connect peer-to-peer | Metered by GB relayed (provider-dependent, roughly $0.05–0.40/GB); or self-host coturn on the VM |
| Map tiles | Production | Self-hosted Protomaps on R2/S3 ≈ $1–10; or provider free tier then paid |
| Upstash Redis (distributed rate limits) | 10k+ users | Free tier → ≈ $10 |
| Sentry | Optional | Free developer tier |
| SMS verification | Only if you enable phone sign-up | ≈ $0.008–0.05 per SMS (Twilio-class); **off by default** |
| Commercial live traffic | Only if you want traffic-aware ETAs | Enterprise pricing (HERE/TomTom/INRIX) |
| Google Device Access (Nest) | To enable Nest cameras | Small one-time registration fee charged by Google |
| Ring Appstore developer | To enable Ring | Program terms set by Ring; users need a Ring subscription |
| Encrypted cloud backup of clips | Optional feature (not built) | Object storage ≈ $0.015/GB-month (R2/B2) |

## Assumptions
- **Location:** half of users share actively. Adaptive sampling yields about 300 accepted samples per active sharer per day, sent in batches → about 150 location API calls/day. Plus about 100 other API calls/day per active user. So ≈ 7,500 invocations per user per month.
- **DB:** one UPSERT per batch + 150–300 thinned history rows/day per sharer (~1 MB per user per 30-day window).
- **Video:** no cloud video. Live view is P2P; the gateway only relays SDP (bytes). Recording is on the user's disk: ~2–8 Mbps per camera, ≈ 20–85 GB per camera per day of continuous 1080p before retention.
- **Routing:** ~2 route requests per active user per day on a self-hosted Valhalla.
- **Traffic & maps:** DOT feeds free (licence permitting); tiles self-hosted.

## Estimates by scale
| | 100 users | 1,000 | 10,000 | 100,000 |
|---|---|---|---|---|
| Vercel (Pro + usage) | $20 | ≈ $25 | ≈ $150 | ≈ $1,200* |
| Neon compute | ≈ $0–20 (may fit Free) | ≈ $40–80 | ≈ $150–300 | ≈ $600–1,200 |
| Neon storage | <$1 | ≈ $1 | ≈ $5 | ≈ $35 |
| VM(s): realtime, gateway, jobs, routing | ≈ $10 | ≈ $15 | ≈ $60 | ≈ $250–400 |
| Email | $0 | $0–20 | ≈ $20 | ≈ $90 |
| Push (Expo) | $0 | $0 | $0 | $0 (consider direct FCM/APNs) |
| Tiles | ≈ $1 | ≈ $2 | ≈ $10 | ≈ $50–100 |
| TURN (if 10% of live views relay) | ≈ $0–5 | ≈ $10 | ≈ $100 | ≈ $1,000 |
| **Total (approx.)** | **$30–60** | **$100–200** | **$500–700** | **$3,000–4,000** |
Plus Apple $99/yr and Google $25 once.

\*At ~100k users, move location ingest off Vercel to a small always-on Node service (same `api-core` code) to avoid per-invocation pricing. That roughly halves that line.

## Scaling bottlenecks (in order)
1. **Location ingest on serverless:** per-invocation cost and Neon connection churn → dedicated ingest service + `neon-ws` pooled connections.
2. **`location_history` size:** monthly partitions; drop partitions instead of `DELETE`.
3. **Geofence evaluation per batch:** cache fences per user in memory on the ingest service.
4. **In-memory rate limiter:** move to Redis.
5. **Realtime fan-out:** single node handles ~10k sockets; shard by user id beyond that.
6. **TURN bandwidth:** the only cost that scales with video. Track the P2P success rate.
7. **Valhalla:** add replicas per region; tiles for all of North America need ~32 GB RAM to build.
