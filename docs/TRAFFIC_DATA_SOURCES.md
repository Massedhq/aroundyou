# Traffic & road data sources

**What we have:** OSM-based routing with typical speeds (Valhalla), community reports, and official incident/work-zone feeds where licensing permits.
**What we don't have:** live traffic **speeds**. OpenStreetMap doesn't provide them. The app says "typical speeds" and `RouteOption.trafficAware` is always `false` until a licensed flow provider is registered (`TrafficRegistry.hasLiveFlow()`).

## Provider abstraction
`packages/navigation-engine/src/traffic.ts` → `TrafficProvider { id, attribution, providesFlow, licenceNote, fetchEvents(bbox) }`. Register providers in `roads.trafficRegistryFromEnv()`; `background-jobs` syncs every 15 minutes into `traffic_events`.

## Candidate feeds (verify terms before enabling)
| Source | Format | Notes |
|---|---|---|
| State DOT work zones | **WZDx** (USDOT open spec) — parser included | Many states publish WZDx; check each state's terms/attribution. Set `WZDX_FEED_URL`. |
| TxDOT (Texas) | DriveTexas / WZDx where available | Confirm current feed URL and terms with TxDOT. |
| 511 systems (state/regional) | Varies (often require an API key + terms) | Add a provider class per system. |
| National Weather Service alerts (api.weather.gov) | GeoJSON, public domain | Good fit for `weather_hazard`; provider not yet written. |
| Commercial flow (HERE, TomTom, INRIX…) | Paid | Only provider type with `providesFlow: true`. Requires a licence. Off by default. |

## Community reports
TTL by type (police 45 min … construction 24 h), duplicate merge within type-specific radius, "still there / not there" votes, Bayesian confidence with age decay, auto-removal on rejections, moderation for new/low-trust accounts, rate limits (10/hour, 40/day), notes blocked above 3 m/s unless passenger mode. Police reports always carry: _"Community-reported observation. Not verified and not live law-enforcement tracking."_
