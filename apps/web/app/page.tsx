import Link from "next/link";
import { SiteNav } from "@/components/Nav";

const features = [
  ["People", "Private family and friend circles. You choose precise, approximate, or paused — per circle — and you can stop any time."],
  ["Drive", "Open-source routing with community road reports. Times use typical speeds; we never pretend to have live traffic we don't have."],
  ["Cameras", "Connect the cameras you already own through standards (ONVIF/RTSP) and official manufacturer APIs. Record locally — no new subscription."],
  ["Safety", "SOS to your circle and emergency contacts, check-ins and trip monitoring. Around You does not replace emergency services."],
];

export default function Home() {
  return (
    <>
      <SiteNav />
      <main id="main" className="container">
        <section className="hero">
          <h1>Everything that matters.<br />All around you.</h1>
          <p className="muted" style={{ fontSize: "1.15rem", maxWidth: 640 }}>
            One private app for your family, your drive, your cameras and your safety — built on open technology so you can drop a few subscriptions.
          </p>
          <div style={{ display: "flex", gap: 12, marginTop: 24, flexWrap: "wrap" }}>
            <Link className="btn primary" href="/register">Create your account</Link>
            <Link className="btn" href="/compatibility">Check your cameras</Link>
          </div>
        </section>
        <section className="grid cols-2" aria-label="Features">
          {features.map(([t, d]) => (
            <article className="card" key={t}><h2 style={{ marginTop: 0 }}>{t}</h2><p className="muted">{d}</p></article>
          ))}
        </section>
        <section className="card" style={{ marginTop: 24 }}>
          <h2 style={{ marginTop: 0 }}>Best on your phone</h2>
          <p className="muted">Background location, push alerts, crash detection and local camera discovery need the Android or iOS app. The web version lets you view your circles, manage cameras and settings — browsers can&apos;t share your location in the background.</p>
        </section>
      </main>
      <footer className="container" style={{ padding: "40px 20px" }}>
        <p className="muted"><Link href="/privacy">Privacy</Link> · <Link href="/terms">Terms</Link> · <Link href="/help">Help</Link></p>
      </footer>
    </>
  );
}
