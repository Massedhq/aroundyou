# Home Bridge setup

The Home Bridge is free software that runs on an **always-on** machine on the same network as your cameras: a mini-PC, old laptop, Raspberry Pi 4/5 (4 GB+), Synology/QNAP NAS with Docker, or a home server.

What it does: finds ONVIF cameras, verifies streams, records continuously with ffmpeg (stream copy, low CPU), enforces retention, reports health, events and recording metadata to your account, and relays live view through an **outbound** connection. You never open ports on your router.

## 1. Requirements
- Docker + Docker Compose (recommended) or Node.js 22 + ffmpeg
- Disk: about 15–60 GB per 1080p camera per week of continuous recording (2–8 Mbps). Use an external drive or a NAS mount.
- Cameras with RTSP/ONVIF enabled (see CAMERA_COMPATIBILITY.md); give each one a **reserved IP** in your router.

## 2. Get the code onto the bridge machine
```bash
git clone <your private repo> around-you && cd around-you
```

## 3. Pair
In the app: **Cameras → Set up Home Bridge → Create pairing code** (valid 15 minutes). Then on the bridge:
```bash
docker compose -f services/home-bridge/docker-compose.yml run --rm bridge npx tsx src/main.ts pair
# enter your Around You URL (e.g. https://app.yourdomain.com) and the 8-character code
```
The bridge stores its own secret in `services/home-bridge/data/bridge.json` (mode 600). Treat that file like a password.

## 4. Discover cameras (optional)
```bash
docker compose -f services/home-bridge/docker-compose.yml run --rm bridge npx tsx src/main.ts discover
```
Then in the app: **Add camera → (brand) → Connect via Home Bridge** and enter the IP, path and the camera's **local** username and password.

## 5. Run
```bash
docker compose -f services/home-bridge/docker-compose.yml up -d
docker compose -f services/home-bridge/docker-compose.yml logs -f bridge
```
Settings (in `docker-compose.yml`): `RETENTION_DAYS` (default 14), `RETENTION_MAX_GB` (200), `CAMERA_GATEWAY_WS_URL` (for remote live view), `RECORDING_ENABLED=false` (live-only).

## 6. Remote live view
Requires the operator to run `services/camera-gateway` (see DEPLOYMENT.md) and set `CAMERA_GATEWAY_WS_URL=wss://gateway.yourdomain.com/bridge`. Media is peer-to-peer WebRTC. Some strict mobile networks need a TURN server (not bundled; see COSTS.md).

## Security notes
- go2rtc listens on `127.0.0.1` only; RTSP re-streaming is disabled.
- The bridge can only report on cameras connected to it (server-enforced).
- Revoke a lost or compromised bridge in **Cameras → bridge → Remove**. Its secret stops working immediately.
