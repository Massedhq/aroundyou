import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { migrate } from "drizzle-orm/neon-http/migrator";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL not set. Copy .env.example to .env and add your Neon connection string.");
  process.exit(1);
}
await migrate(drizzle(neon(url)), { migrationsFolder: new URL("../../migrations", import.meta.url).pathname });
console.log("Migrations applied.");
