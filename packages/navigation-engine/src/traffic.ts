import type { LatLng } from "@around-you/shared-types";

/**
 * Traffic-provider abstraction. Each provider declares its licence and
 * coverage so the UI can attribute sources and never present community
 * reports or DOT incidents as comprehensive live traffic speeds.
 */

export type TrafficEventKind = "incident" | "construction" | "closure" | "congestion" | "weather";

export interface TrafficEvent {
  sourceId: string;
  externalId: string;
  kind: TrafficEventKind;
  description: string;
  location: LatLng;
  severity: "minor" | "moderate" | "major" | "unknown";
  startsAt: string | null;
  endsAt: string | null;
  updatedAt: string;
}

export interface BoundingBox {
  south: number;
  west: number;
  north: number;
  east: number;
}

export interface TrafficProvider {
  id: string;
  displayName: string;
  attribution: string;
  /** Whether this provider supplies flow speeds (true) or only discrete events. */
  providesFlow: boolean;
  licenceNote: string;
  isConfigured(): boolean;
  fetchEvents(bbox: BoundingBox): Promise<TrafficEvent[]>;
}

export class TrafficRegistry {
  private providers = new Map<string, TrafficProvider>();

  register(p: TrafficProvider) {
    this.providers.set(p.id, p);
  }

  configured(): TrafficProvider[] {
    return [...this.providers.values()].filter((p) => p.isConfigured());
  }

  /** True only if a configured provider actually supplies flow data. */
  hasLiveFlow(): boolean {
    return this.configured().some((p) => p.providesFlow);
  }

  async events(bbox: BoundingBox): Promise<{ events: TrafficEvent[]; errors: Array<{ sourceId: string; message: string }> }> {
    const results = await Promise.allSettled(this.configured().map((p) => p.fetchEvents(bbox).then((e) => ({ p, e }))));
    const events: TrafficEvent[] = [];
    const errors: Array<{ sourceId: string; message: string }> = [];
    results.forEach((r, i) => {
      if (r.status === "fulfilled") events.push(...r.value.e);
      else errors.push({ sourceId: this.configured()[i]!.id, message: String(r.reason) });
    });
    return { events, errors };
  }
}

/**
 * Generic WZDx (Work Zone Data Exchange) provider. WZDx is the USDOT
 * open specification many state DOTs publish construction/closure feeds
 * in. Feed URLs and licence terms vary by state — configure per feed.
 */
export class WzdxProvider implements TrafficProvider {
  providesFlow = false;
  constructor(
    public id: string,
    public displayName: string,
    private feedUrl: string | undefined,
    public attribution: string,
    public licenceNote: string,
    private fetchImpl: typeof fetch = fetch,
  ) {}

  isConfigured() {
    return !!this.feedUrl;
  }

  async fetchEvents(bbox: BoundingBox): Promise<TrafficEvent[]> {
    if (!this.feedUrl) return [];
    const res = await this.fetchImpl(this.feedUrl);
    if (!res.ok) throw new Error(`${this.id}: HTTP ${res.status}`);
    return parseWzdx(this.id, (await res.json()) as { features?: WzdxFeature[] }, bbox);
  }
}

interface WzdxFeature {
  id?: string;
  geometry?: { type: string; coordinates: unknown };
  properties?: {
    core_details?: { event_type?: string; description?: string; update_date?: string };
    start_date?: string;
    end_date?: string;
    vehicle_impact?: string;
  };
}

function firstCoord(geom: WzdxFeature["geometry"]): LatLng | null {
  if (!geom) return null;
  let c: unknown = geom.coordinates;
  while (Array.isArray(c) && Array.isArray(c[0])) c = c[0];
  if (Array.isArray(c) && typeof c[0] === "number" && typeof c[1] === "number") return { lng: c[0], lat: c[1] };
  return null;
}

export function parseWzdx(sourceId: string, json: { features?: WzdxFeature[] }, bbox: BoundingBox): TrafficEvent[] {
  const out: TrafficEvent[] = [];
  for (const f of json.features ?? []) {
    const p = firstCoord(f.geometry);
    if (!p) continue;
    if (p.lat < bbox.south || p.lat > bbox.north || p.lng < bbox.west || p.lng > bbox.east) continue;
    const props = f.properties ?? {};
    const impact = props.vehicle_impact ?? "";
    out.push({
      sourceId,
      externalId: String(f.id ?? `${p.lat},${p.lng}`),
      kind: impact === "all-lanes-closed" ? "closure" : "construction",
      description: props.core_details?.description ?? "Work zone",
      location: p,
      severity: impact === "all-lanes-closed" ? "major" : impact.includes("some-lanes") ? "moderate" : "unknown",
      startsAt: props.start_date ?? null,
      endsAt: props.end_date ?? null,
      updatedAt: props.core_details?.update_date ?? new Date().toISOString(),
    });
  }
  return out;
}
