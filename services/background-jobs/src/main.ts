/**
 * Long-running worker (Fly.io / Railway / a home server). Handles the
 * jobs that need minute-level timing, which Vercel Hobby cron can't do.
 * Uses DATABASE_DRIVER=neon-ws or pg.
 */
import { account, roads, safety } from "@around-you/api-core";
import { getDb } from "@around-you/database";
import { ExpoPushProvider } from "@around-you/notifications";

const db = getDb(process.env.DATABASE_URL, process.env.DATABASE_DRIVER ?? "pg");
const push = process.env.PUSH_ENABLED === "true" ? new ExpoPushProvider(process.env.EXPO_ACCESS_TOKEN) : null;
const traffic = roads.trafficRegistryFromEnv();
const bbox = process.env.TRAFFIC_BBOX?.split(",").map(Number); // south,west,north,east

const every = (ms: number, name: string, fn: () => Promise<unknown>) => {
  const run = () => fn().then((r) => console.log(`[jobs] ${name}`, JSON.stringify(r))).catch((e) => console.error(`[jobs] ${name} failed:`, e.message));
  run();
  setInterval(run, ms);
};

every(60_000, "check-ins", () => safety.escalateMissedCheckIns(db, push));
every(60 * 60_000, "account-deletions", () => account.executeDueDeletions(db));
every(6 * 60 * 60_000, "location-retention", () => account.purgeLocationHistory(db, Number(process.env.LOCATION_HISTORY_RETENTION_DAYS ?? 30)));
if (bbox?.length === 4) every(15 * 60_000, "traffic-sync", () => roads.syncTrafficEvents(db, traffic, { south: bbox[0]!, west: bbox[1]!, north: bbox[2]!, east: bbox[3]! }));
