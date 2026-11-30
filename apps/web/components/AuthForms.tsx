"use client";
import { useState } from "react";
import { ApiError } from "@around-you/api-client";
import { api, tokens } from "@/lib/browser";

function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError(e instanceof ApiError ? e.message : "Couldn't reach Around You. Check your connection."); } finally { setBusy(false); }
  };
  return { busy, error, run, setError };
}

export function LoginForm() {
  const { busy, error, run } = useSubmit();
  const [needMfa, setNeedMfa] = useState(false);
  return (
    <form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); run(async () => {
      try {
        const r = await api.post<{ accessToken: string; refreshToken: string }>("/api/auth/login", { email: f.get("email"), password: f.get("password"), mfaCode: f.get("mfaCode") || undefined, platform: "web", deviceName: "Web browser" }, false);
        await tokens.set(r); location.href = "/dashboard";
      } catch (err) { if (err instanceof ApiError && err.code === "mfa_required") { setNeedMfa(true); throw err; } throw err; }
    }); }}>
      <label htmlFor="email">Email</label><input id="email" name="email" type="email" autoComplete="email" required />
      <label htmlFor="password">Password</label><input id="password" name="password" type="password" autoComplete="current-password" required />
      {needMfa && <><label htmlFor="mfaCode">6-digit code</label><input id="mfaCode" name="mfaCode" inputMode="numeric" pattern="\d{6}" autoComplete="one-time-code" required /></>}
      {error && <p role="alert" className="error">{error}</p>}
      <button className="btn primary" disabled={busy} style={{ width: "100%", marginTop: 16 }}>{busy ? "Signing in…" : "Sign in"}</button>
    </form>
  );
}

export function RegisterForm() {
  const { busy, error, run } = useSubmit();
  const [done, setDone] = useState(false);
  if (done) return <p role="status">Check your email for a link to verify your account, then sign in.</p>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); run(async () => {
      await api.post("/api/auth/register", { email: f.get("email"), password: f.get("password"), displayName: f.get("displayName"), acceptedTermsVersion: "2026-11-draft", ageAttestation: f.get("age") === "on" ? "13_or_older" : "guardian_managed" }, false);
      setDone(true);
    }); }}>
      <label htmlFor="displayName">Your name</label><input id="displayName" name="displayName" required maxLength={60} autoComplete="name" />
      <label htmlFor="email">Email</label><input id="email" name="email" type="email" required autoComplete="email" />
      <label htmlFor="password">Password</label><input id="password" name="password" type="password" required minLength={10} autoComplete="new-password" aria-describedby="pwhelp" />
      <p id="pwhelp" className="muted">At least 10 characters with a letter and a number.</p>
      <label style={{ display: "flex", gap: 10, alignItems: "center", fontWeight: 400 }}><input type="checkbox" name="age" required style={{ width: 22, minHeight: 22 }} /> I am 13 or older</label>
      <label style={{ display: "flex", gap: 10, alignItems: "center", fontWeight: 400 }}><input type="checkbox" required style={{ width: 22, minHeight: 22 }} /> I agree to the <a href="/terms">Terms</a> and <a href="/privacy">Privacy Policy</a></label>
      {error && <p role="alert" className="error">{error}</p>}
      <button className="btn primary" disabled={busy} style={{ width: "100%", marginTop: 16 }}>{busy ? "Creating…" : "Create account"}</button>
    </form>
  );
}

export function ForgotForm() {
  const { busy, error, run } = useSubmit();
  const [sent, setSent] = useState(false);
  if (sent) return <p role="status">If that email has an account, a reset link is on its way.</p>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); run(async () => { await api.post("/api/auth/forgot-password", { email: f.get("email") }, false); setSent(true); }); }}>
      <label htmlFor="email">Email</label><input id="email" name="email" type="email" required />
      {error && <p role="alert" className="error">{error}</p>}
      <button className="btn primary" disabled={busy} style={{ width: "100%", marginTop: 16 }}>Send reset link</button>
    </form>
  );
}

export function ResetForm({ token }: { token: string }) {
  const { busy, error, run } = useSubmit();
  const [ok, setOk] = useState(false);
  if (ok) return <p role="status">Password updated. You've been signed out everywhere. <a href="/login">Sign in</a></p>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); run(async () => { await api.post("/api/auth/reset-password", { token, password: f.get("password") }, false); setOk(true); }); }}>
      <label htmlFor="password">New password</label><input id="password" name="password" type="password" minLength={10} required autoComplete="new-password" />
      {error && <p role="alert" className="error">{error}</p>}
      <button className="btn primary" disabled={busy} style={{ width: "100%", marginTop: 16 }}>Update password</button>
    </form>
  );
}

export function VerifyEmail({ token }: { token: string }) {
  const { error, run } = useSubmit();
  const [ok, setOk] = useState(false);
  return ok ? <p role="status">Email verified. <a href="/login">Sign in</a></p> : (
    <div>{error ? <p role="alert" className="error">{error}</p> : null}
      <button className="btn primary" onClick={() => run(async () => { await api.post("/api/auth/verify-email", { token }, false); setOk(true); })}>Confirm my email</button></div>
  );
}
