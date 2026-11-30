import "./load-env";
import { checkDatabase } from "../health";
const r = await checkDatabase();
console.log(JSON.stringify(r, null, 2));
process.exit(r.ok ? 0 : 1);
