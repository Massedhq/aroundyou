import "./load-env";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";

// Migrations need a direct (non-pooled) connection. Fall back to the pooled one if that's all we have.
const url = process.env.DATABASE_URL || process.env.DATABASE_URL_POOLED;
if (!url) {
  console.error("DATABASE_URL not set. Open .env in the around-you folder and paste your Neon connection string after DATABASE_URL=");
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: url, max: 1 });
try {
  await migrate(drizzle(pool), { migrationsFolder: fileURLToPath(new URL("../../migrations", import.meta.url)) });
  console.log("Migrations applied.");
} catch (e) {
  console.error("Migration failed:", (e as Error).message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
