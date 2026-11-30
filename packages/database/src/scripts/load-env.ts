/**
 * Loads the repo-root .env for CLI scripts (migrate, seed, health).
 * pnpm runs these from packages/database, so we walk up from the current
 * folder until we find a .env file. Values already set in the shell win.
 */
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

let dir = process.cwd();
for (;;) {
  const candidate = join(dir, ".env");
  if (existsSync(candidate)) {
    process.loadEnvFile(candidate);
    break;
  }
  const parent = dirname(dir);
  if (parent === dir) break;
  dir = parent;
}
