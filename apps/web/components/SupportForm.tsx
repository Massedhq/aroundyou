"use client";
import { useState } from "react";
import { api } from "@/lib/browser";
export function SupportForm() {
  const [done, setDone] = useState(false);
  if (done) return <p role="status">Thanks — we got your message.</p>;
  return (
    <form className="card" onSubmit={async (e) => { e.preventDefault(); const f = new FormData(e.currentTarget); await api.post("/api/support", { subject: f.get("subject"), body: f.get("body") }, false); setDone(true); }}>
      <h2 style={{ marginTop: 0 }}>Contact support</h2>
      <label htmlFor="subject">Subject</label><input id="subject" name="subject" required minLength={3} />
      <label htmlFor="body">How can we help?</label><textarea id="body" name="body" required minLength={10} rows={5} />
      <button className="btn primary" style={{ marginTop: 12 }}>Send</button>
    </form>
  );
}
