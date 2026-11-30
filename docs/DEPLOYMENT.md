# Deployment

## 1. GitHub (private repo `around-you`)
```bash
cd around-you
git remote add origin git@github.com:<you>/around-you.git
git push -u origin main
```
Create it as **Private** first: `gh repo create around-you --private --source . --push`. CI runs on every push (`.github/workflows/ci.yml`).

## 2. Neon
1. console.neon.tech → New project `around-you` (region near your users, e.g. AWS us-east-2 / us-central for Texas).
2. **Connect** → copy the direct connection string → `DATABASE_URL`; copy the pooled one (`-pooler`) → `DATABASE_URL_POOLED`.
3. Create a `dev` branch for local development and use its string in your local `.env`.
4. From your machine: `pnpm db:migrate && pnpm db:seed && pnpm db:health` (PostGIS is enabled by the first migration).

## 3. Vercel (web + API)
1. vercel.com → Add New Project → import the GitHub repo.
2. **Root Directory:** `apps/web` (install/build commands come from `apps/web/vercel.json`).
3. Environment variables (Production + Preview): every server variable from `.env.example` that you use. At minimum: `DATABASE_URL`, `AUTH_JWT_SECRET`, `ENCRYPTION_KEY`, `ENCRYPTION_KEY_ID`, `IP_HASH_SALT`, `APP_URL`, `CRON_SECRET`, `RESEND_API_KEY`, `EMAIL_FROM`. Use a **separate Neon branch** for Preview.
4. Commercial use requires **Vercel Pro**; Hobby is personal/non-commercial only.
5. Custom domain: Project → Domains → add `app.yourdomain.com`, then set `APP_URL` and `EXPO_PUBLIC_APP_DOMAIN` to match. For universal links, host `/.well-known/apple-app-site-association` and `/.well-known/assetlinks.json` (templates in `apps/web/public/.well-known/` after you add your Team ID and SHA-256 fingerprint).
6. Cron: `vercel.json` runs `/api/cron/maintenance` daily (deletions, retention, check-in sweep). Minute-level check-in escalation needs `services/background-jobs`.
7. Error monitoring: Vercel runtime logs by default. Optional Sentry (free developer tier): add `@sentry/nextjs` and `SENTRY_DSN`.
8. After deploying: `node scripts/smoke-test.mjs https://app.yourdomain.com`.

## 4. Persistent services (one small VM)
A single 2–4 vCPU VM (e.g. Hetzner, DigitalOcean, Fly.io) runs these behind Caddy (automatic HTTPS):
```
services/realtime        :8081  wss://rt.yourdomain.com/ws      env: AUTH_JWT_SECRET, REALTIME_PUBLISH_SECRET
services/camera-gateway  :8080  https://gw.yourdomain.com       env: CAMERA_GATEWAY_SECRET, API_URL, ALLOWED_ORIGINS
services/background-jobs        (no port)                       env: DATABASE_URL_POOLED as DATABASE_URL, DATABASE_DRIVER=neon-ws
services/routing (Valhalla) :8002  restrict to the API          see services/routing/README.md
```
Start each with `pnpm --filter @around-you/<name> start` under systemd or Docker. Then set `REALTIME_URL`, `CAMERA_GATEWAY_URL` and `ROUTING_ENGINE_URL` in Vercel, and `EXPO_PUBLIC_REALTIME_URL` for the app.

## 5. Map tiles
Don't use `tile.openstreetmap.org` for production (usage policy). Options: self-host a Protomaps PMTiles file on object storage (cheapest at scale), or a provider's free tier (MapTiler/Stadia) within its terms. Set `NEXT_PUBLIC_MAP_STYLE_URL` and `EXPO_PUBLIC_MAP_STYLE_URL`.

## Environments
| | Database | Web | Notes |
|---|---|---|---|
| Local | Neon `dev` branch or Docker PostGIS | `pnpm dev:web` | emails print to console |
| Preview | Neon `preview` branch | Vercel preview deployments | per-PR |
| Production | Neon `main` | Vercel production | Pro plan |
