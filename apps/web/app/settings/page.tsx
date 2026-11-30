"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api, isSignedIn, tokens } from "@/lib/browser";
import { Wordmark } from "@/components/Logo";

type Session = { id: string; deviceName: string | null; platform: string | null; createdAt: string; current: boolean };
type Me = { email: string; emailVerifiedAt: string | null; mfaEnabledAt: string | null; profile: { displayName: string } | null; pendingDeletion: { scheduledFor: string } | null };

export default function Settings() {
  const [me, setMe] = useState<Me | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [mfa, setMfa] = useState<{ secret: string; otpauthUri: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const refresh = async () => { setMe(await api.get<Me>("/api/me")); setSessions(await api.get<Session[]>("/api/auth/sessions")); };
  useEffect(() => { if (!isSignedIn()) location.href = "/login"; else refresh().catch((e) => setMsg(e.message)); }, []);

  return (
    <>
      <header className="container nav"><Wordmark /><Link className="btn" href="/dashboard">Back to app</Link></header>
      <main id="main" className="container grid" style={{ paddingBottom: 40 }}>
        <h1>Settings</h1>
        {msg && <p role="status">{msg}</p>}
        <section className="card"><h2 style={{ marginTop: 0 }}>Account</h2>
          <p>{me?.profile?.displayName} · {me?.email} {me && !me.emailVerifiedAt && <><span className="badge">unverified</span> <button className="btn" onClick={async () => { await api.post("/api/auth/resend-verification"); setMsg("Verification email sent."); }}>Resend</button></>}</p>
        </section>
        <section className="card"><h2 style={{ marginTop: 0 }}>Two-step verification</h2>
          {me?.mfaEnabledAt ? <p>On since {new Date(me.mfaEnabledAt).toLocaleDateString()}.</p> : mfa ? (
            <form onSubmit={async (e) => { e.preventDefault(); const code = new FormData(e.currentTarget).get("code"); try { await api.post("/api/auth/mfa/confirm", { code }); setMfa(null); setMsg("Two-step verification is on."); refresh(); } catch (er) { setMsg((er as Error).message); } }}>
              <p>Add this key to your authenticator app (or open the link on your phone):</p>
              <p><code style={{ fontSize: "1.1rem", wordBreak: "break-all" }}>{mfa.secret}</code></p>
              <p><a href={mfa.otpauthUri}>Open in authenticator</a></p>
              <label htmlFor="code">Enter the 6-digit code</label><input id="code" name="code" inputMode="numeric" pattern="\d{6}" required />
              <button className="btn primary" style={{ marginTop: 12 }}>Turn on</button>
            </form>
          ) : <button className="btn primary" onClick={async () => setMfa(await api.post("/api/auth/mfa/setup"))}>Set up</button>}
        </section>
        <section className="card"><h2 style={{ marginTop: 0 }}>Signed-in devices</h2>
          <table><thead><tr><th>Device</th><th>Since</th><th></th></tr></thead><tbody>
            {sessions.map((s) => <tr key={s.id}><td>{s.deviceName ?? s.platform ?? "Unknown"} {s.current && <span className="badge">this one</span>}</td><td>{new Date(s.createdAt).toLocaleString()}</td>
              <td>{!s.current && <button className="btn" onClick={async () => { await api.del(`/api/auth/sessions/${s.id}`); refresh(); }}>Sign out</button>}</td></tr>)}
          </tbody></table>
        </section>
        <section className="card"><h2 style={{ marginTop: 0 }}>Your data</h2>
          <button className="btn" onClick={async () => {
            const data = await api.get("/api/me/export");
            const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" })); a.download = "around-you-export.json"; a.click();
          }}>Download my data</button>
        </section>
        <section className="card" style={{ borderColor: "var(--danger)" }}><h2 style={{ marginTop: 0 }}>Delete account</h2>
          {me?.pendingDeletion ? (<><p>Your account will be permanently deleted on {new Date(me.pendingDeletion.scheduledFor).toLocaleDateString()}.</p>
            <button className="btn" onClick={async () => { await api.post("/api/me/delete/cancel"); refresh(); }}>Keep my account</button></>) : (
            <form onSubmit={async (e) => { e.preventDefault(); const pw = new FormData(e.currentTarget).get("pw");
              if (!confirm("Delete your account? Location sharing stops now, and everything is erased after 14 days.")) return;
              try { await api.post("/api/me/delete", { password: pw }); await tokens.clear(); location.href = "/"; } catch (er) { setMsg((er as Error).message); } }}>
              <p className="muted">Sharing stops immediately. After a 14-day grace period your account and data are permanently erased. Recordings on your own storage are not touched.</p>
              <label htmlFor="pw">Confirm your password</label><input id="pw" name="pw" type="password" required autoComplete="current-password" />
              <button className="btn danger" style={{ marginTop: 12 }}>Delete my account</button>
            </form>)}
        </section>
      </main>
    </>
  );
}
