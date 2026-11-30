import { SiteNav } from "@/components/Nav";
import { readFileSync } from "node:fs";
import { join } from "node:path";
export const metadata = { title: "Terms of Service" };
export const dynamic = "force-static";
export default function Page() {
  let text = "";
  try { text = readFileSync(join(process.cwd(), "../../docs/legal/TERMS_OF_SERVICE.md"), "utf8"); } catch { text = "Draft pending legal review."; }
  return (<><SiteNav /><main id="main" className="container card" style={{ marginBottom: 40 }}><p className="badge">DRAFT — pending legal review</p><pre style={{ whiteSpace: "pre-wrap", fontFamily: "inherit" }}>{text}</pre></main></>);
}
