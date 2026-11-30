"use client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { api, isSignedIn, tokens } from "@/lib/browser";
import { Wordmark } from "@/components/Logo";
import { MemberMap } from "@/components/MemberMap";

type Circle = { id: string; name: string; kind: string; role: string; memberCount: number };
type Member = { userId: string; displayName: string; isMe: boolean; sharing: string; hiddenReason?: string; freshness?: string;
  location: null | { lat: number; lng: number; accuracyM: number; address: string | null; motion: string; speedMps: number | null; battery: number | null; recordedAt: string } };
type Camera = { id: string; name: string; status: string; privacyMode: boolean; capabilities: string[]; isOwner: boolean };
type Notif = { id: string; title: string; body: string; priority: string; createdAt: string; readAt: string | null };

const ago = (iso: string) => { const s = (Date.now() - Date.parse(iso)) / 1000; return s < 90 ? "just now" : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`; };

export default function Dashboard() {
  const [circles, setCircles] = useState<Circle[] | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [cams, setCams] = useState<Camera[]>([]);
  const [notifs, setNotifs] = useState<Notif[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [invite, setInvite] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [c, cam, n] = await Promise.all([api.get<Circle[]>("/api/circles"), api.get<Camera[]>("/api/cameras"), api.get<Notif[]>("/api/notifications?limit=20")]);
      setCircles(c); setCams(cam); setNotifs(n);
      setActive((a) => a ?? c[0]?.id ?? null);
    } catch (e) { setErr((e as Error).message); }
  }, []);

  useEffect(() => { if (!isSignedIn()) { location.href = "/login"; return; } load(); }, [load]);
  useEffect(() => {
    if (!active) return;
    const tick = () => api.get<Member[]>(`/api/circles/${active}/members`).then(setMembers).catch((e) => setErr(e.message));
    tick();
    const id = setInterval(tick, 30_000); // web has no push channel; light polling while the tab is open
    return () => clearInterval(id);
  }, [active]);

  const me = members.find((m) => m.isMe);
  const pins = members.filter((m) => m.location).map((m) => ({ id: m.userId, label: m.displayName, lat: m.location!.lat, lng: m.location!.lng, accuracyM: m.location!.accuracyM, stale: m.freshness !== "live" }));

  return (
    <>
      <header className="container nav">
        <Wordmark />
        <nav style={{ display: "flex", gap: 8 }}><Link className="btn" href="/settings">Settings</Link>
          <button className="btn" onClick={async () => { await api.post("/api/auth/logout").catch(() => {}); await tokens.clear(); location.href = "/"; }}>Sign out</button></nav>
      </header>
      <main id="main" className="container grid" style={{ paddingBottom: 40 }}>
        {err && <p role="alert" className="error">{err}</p>}
        <section className="card" aria-labelledby="people-h">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <h2 id="people-h" style={{ margin: 0 }}>People</h2>
            {circles && circles.length > 0 && (
              <select aria-label="Circle" value={active ?? ""} onChange={(e) => setActive(e.target.value)} style={{ maxWidth: 260 }}>
                {circles.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.memberCount})</option>)}
              </select>
            )}
          </div>
          {circles === null ? <p className="muted">Loading…</p> : circles.length === 0 ? (
            <CreateCircle onDone={load} />
          ) : (
            <>
              <p className="muted" style={{ marginTop: 8 }}>The web app shows locations people share with you. To share your own location, use the phone app — browsers can&apos;t update it in the background.</p>
              <MemberMap pins={pins} />
              <ul style={{ listStyle: "none", padding: 0 }}>
                {members.map((m) => (
                  <li key={m.userId} style={{ padding: "12px 0", borderBottom: "1px solid var(--border)" }}>
                    <strong>{m.displayName}{m.isMe ? " (you)" : ""}</strong>{" "}
                    {m.isMe ? <span className="badge">{m.sharing === "paused" ? "Not sharing" : `Sharing: ${m.sharing}`}</span>
                      : m.location ? <span className={`badge ${m.freshness === "live" ? "live" : "delayed"}`}>{m.freshness}</span>
                      : <span className="badge off">{m.hiddenReason === "sharing_paused" ? "Not sharing" : m.hiddenReason === "sharing_expired" ? "Sharing ended" : "No location"}</span>}
                    {m.location && <div className="muted">{m.location.address ?? `${m.location.lat.toFixed(4)}, ${m.location.lng.toFixed(4)}`} · {m.location.motion}
                      {m.location.speedMps != null && m.location.motion === "driving" ? ` · ${Math.round(m.location.speedMps * 2.237)} mph` : ""}
                      {m.location.battery != null ? ` · 🔋 ${Math.round(m.location.battery * 100)}%` : ""} · {ago(m.location.recordedAt)}</div>}
                  </li>
                ))}
              </ul>
              {me && active && <SharingControls circleId={active} current={me.sharing} onSaved={() => setActive(active)} />}
              <button className="btn" onClick={async () => { const r = await api.post<{ code: string }>(`/api/circles/${active}/invites`, {}); setInvite(r.code); }}>Create invite code</button>
              {invite && <p role="status">Invite code: <strong style={{ fontSize: "1.3rem", letterSpacing: 2 }}>{invite}</strong> (expires in 72 h, single use)</p>}
            </>
          )}
        </section>
        <div className="grid cols-2">
          <section className="card" aria-labelledby="cam-h">
            <h2 id="cam-h" style={{ marginTop: 0 }}>Cameras</h2>
            {cams.length === 0 ? <p className="muted">No cameras yet. Pair a Home Bridge from the phone app, or <Link href="/compatibility">check compatibility</Link>.</p> : (
              <ul style={{ paddingLeft: 18 }}>{cams.map((c) => <li key={c.id}>{c.name} — <span className="badge">{c.privacyMode ? "privacy mode" : c.status}</span> <span className="muted">{c.capabilities.length ? c.capabilities.join(", ") : "capabilities not verified yet"}</span></li>)}</ul>
            )}
          </section>
          <section className="card" aria-labelledby="n-h">
            <h2 id="n-h" style={{ marginTop: 0 }}>Activity</h2>
            {notifs.length === 0 ? <p className="muted">Nothing yet.</p> : (
              <ul style={{ listStyle: "none", padding: 0 }} aria-live="polite">
                {notifs.map((n) => <li key={n.id} style={{ padding: "8px 0", borderBottom: "1px solid var(--border)", fontWeight: n.readAt ? 400 : 600 }}>
                  {n.priority === "critical" && <span className="badge" style={{ background: "var(--danger)", color: "var(--on-danger)" }}>URGENT</span>} {n.title}<div className="muted">{n.body} · {ago(n.createdAt)}</div></li>)}
              </ul>
            )}
          </section>
        </div>
      </main>
    </>
  );
}

function CreateCircle({ onDone }: { onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <form onSubmit={async (e) => { e.preventDefault(); setBusy(true); const f = new FormData(e.currentTarget);
      try {
        if (f.get("code")) await api.post("/api/invites/accept", { code: f.get("code") });
        else await api.post("/api/circles", { name: f.get("name"), kind: f.get("kind") });
        onDone();
      } finally { setBusy(false); } }}>
      <p className="muted">Create a private circle, or join one with an invite code.</p>
      <div className="grid cols-3">
        <div><label htmlFor="name">Circle name</label><input id="name" name="name" placeholder="Family" /></div>
        <div><label htmlFor="kind">Type</label><select id="kind" name="kind"><option value="family">Family</option><option value="friends">Friends</option></select></div>
        <div><label htmlFor="code">…or invite code</label><input id="code" name="code" placeholder="ABCD2345" autoCapitalize="characters" /></div>
      </div>
      <button className="btn primary" disabled={busy} style={{ marginTop: 12 }}>Continue</button>
    </form>
  );
}

function SharingControls({ circleId, current, onSaved }: { circleId: string; current: string; onSaved: () => void }) {
  const set = async (precision: string) => { await api.put("/api/sharing", { circleId, precision, shareSpeed: precision === "precise", shareBattery: true, expiresAt: null }); onSaved(); };
  return (
    <fieldset style={{ border: "1px solid var(--border)", borderRadius: 14, margin: "12px 0", padding: 12 }}>
      <legend>Your sharing with this circle</legend>
      {(["precise", "approximate", "paused"] as const).map((p) => (
        <button key={p} className={`btn ${current === p ? "primary" : ""}`} aria-pressed={current === p} onClick={() => set(p)} style={{ marginRight: 8 }}>{p === "paused" ? "Pause" : p[0]!.toUpperCase() + p.slice(1)}</button>
      ))}
    </fieldset>
  );
}
