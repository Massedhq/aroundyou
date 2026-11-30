"use client";
import { useEffect, useState } from "react";
import { api, isSignedIn } from "@/lib/browser";
import { Wordmark } from "@/components/Logo";

/** Admin dashboard. Aggregates only — no access to private camera feeds or precise location histories. */
export default function Admin() {
  const [o, setO] = useState<Record<string, unknown> | null>(null);
  const [pending, setPending] = useState<Array<{ id: string; type: string; note: string | null; createdAt: string }>>([]);
  const [flags, setFlags] = useState<Array<{ key: string; enabled: boolean; description: string | null }>>([]);
  const [err, setErr] = useState<string | null>(null);
  const load = async () => {
    try { setO(await api.get("/api/admin/overview")); setPending(await api.get<typeof pending>("/api/admin/reports/pending").catch(() => [])); setFlags(await api.get("/api/admin/flags")); }
    catch (e) { setErr((e as Error).message); }
  };
  useEffect(() => { if (!isSignedIn()) location.href = "/login"; else load(); }, []);
  return (
    <>
      <header className="container nav"><Wordmark /><span className="badge">Admin</span></header>
      <main id="main" className="container grid" style={{ paddingBottom: 40 }}>
        {err && <p role="alert" className="error">{err} — admin access requires an admin role and two-step verification.</p>}
        {o && <section className="card"><h2 style={{ marginTop: 0 }}>Health & usage</h2><pre style={{ whiteSpace: "pre-wrap" }}>{JSON.stringify(o, null, 2)}</pre>
          <p className="muted">Estimated costs: see COSTS.md. Error monitoring: Vercel logs (and Sentry if SENTRY_DSN is set).</p></section>}
        <section className="card"><h2 style={{ marginTop: 0 }}>Road reports awaiting moderation</h2>
          {pending.length === 0 ? <p className="muted">Queue empty.</p> : <table><tbody>{pending.map((r) => <tr key={r.id}><td>{r.type}</td><td>{r.note}</td><td>{new Date(r.createdAt).toLocaleString()}</td>
            <td><button className="btn" onClick={async () => { await api.post("/api/admin/reports/moderate", { ids: [r.id], action: "approve" }); load(); }}>Approve</button>{" "}
            <button className="btn danger" onClick={async () => { await api.post("/api/admin/reports/moderate", { ids: [r.id], action: "remove" }); load(); }}>Remove</button></td></tr>)}</tbody></table>}
        </section>
        <section className="card"><h2 style={{ marginTop: 0 }}>Feature flags</h2>
          <table><tbody>{flags.map((f) => <tr key={f.key}><td><code>{f.key}</code></td><td>{f.description}</td><td>
            <button className={`btn ${f.enabled ? "primary" : ""}`} aria-pressed={f.enabled} onClick={async () => { await api.put("/api/admin/flags", { key: f.key, enabled: !f.enabled }); load(); }}>{f.enabled ? "On" : "Off"}</button></td></tr>)}</tbody></table>
        </section>
      </main>
    </>
  );
}
