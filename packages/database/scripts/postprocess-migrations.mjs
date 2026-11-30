// drizzle-kit wraps custom PostGIS types in quotes ("geography(Point,4326)"), which Postgres rejects.
// It also doesn't emit CREATE EXTENSION. This fixes every migration file idempotently.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
const dir = new URL("../migrations/", import.meta.url);
for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql"))) {
  const p = new URL(f, dir);
  let s = readFileSync(p, "utf8").replaceAll('"geography(Point,4326)"', "geography(Point,4326)");
  if (f.startsWith("0000_") && !s.startsWith("CREATE EXTENSION IF NOT EXISTS postgis")) s = "CREATE EXTENSION IF NOT EXISTS postgis;--> statement-breakpoint\n" + s;
  writeFileSync(p, s);
}
console.log("Migrations post-processed.");
