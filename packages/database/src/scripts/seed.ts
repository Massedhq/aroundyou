/**
 * Seeds REFERENCE data (camera manufacturers + feature flags) for any env.
 * Demo users are only created when SEED_DEMO_DATA=true AND NODE_ENV !== production.
 */
import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { BRANDS } from "@around-you/camera-engine";
import * as t from "../schema/index";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL not set");
const db = drizzle(neon(url));

for (const b of BRANDS) {
  await db.insert(t.cameraManufacturers)
    .values({ id: b.id, name: b.name, status: b.status, methods: b.methods, notes: b.notes, docsUrl: b.docsUrl ?? null })
    .onConflictDoUpdate({ target: t.cameraManufacturers.id, set: { name: b.name, status: b.status, methods: b.methods, notes: b.notes, docsUrl: b.docsUrl ?? null } });
}
const flags = [
  ["crash_detection", false, "Experimental potential crash detection"],
  ["community_reports", true, "Community road reporting"],
  ["home_bridge", true, "Local Home Bridge pairing"],
  ["phone_registration", false, "SMS phone verification (costs money per SMS)"],
] as const;
for (const [key, enabled, description] of flags) {
  await db.insert(t.featureFlags).values({ key, enabled, description }).onConflictDoNothing();
}
console.log(`Seeded ${BRANDS.length} manufacturers and ${flags.length} feature flags.`);

if (process.env.SEED_DEMO_DATA === "true" && process.env.NODE_ENV !== "production") {
  console.log("SEED_DEMO_DATA=true — demo data is for local development only. Create demo users via the app's registration flow.");
}
