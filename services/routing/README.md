# Routing engine (Valhalla)

Valhalla is the open-source routing engine Around You uses for turn-by-turn directions. It must run on an always-on server (it is **not** a Vercel function).

- Data: OpenStreetMap extracts from Geofabrik (ODbL — attribution "© OpenStreetMap contributors" is shown in the app).
- Start with your state; add regions by listing more `tile_urls` (comma-separated).
- Put it behind HTTPS (Caddy or Cloudflare Tunnel) and restrict access to your API's IPs or add a shared header via the proxy.
- No live traffic: Valhalla uses typical speeds. The app labels routes accordingly.

Hosting estimate: a 4 vCPU / 8 GB VM (Hetzner CX32 ≈ €7/month) serves a single US state comfortably. See COSTS.md.
