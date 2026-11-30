import { BRANDS, statusLabel } from "@around-you/camera-engine";
import { SiteNav } from "@/components/Nav";
export const metadata = { title: "Camera compatibility" };

export default function Page() {
  return (
    <>
      <SiteNav />
      <main id="main" className="container" style={{ paddingBottom: 40 }}>
        <h1>Camera compatibility</h1>
        <p className="muted">These are target integrations, not guarantees. Each camera is tested by your Home Bridge when you add it, and the app only shows controls your camera actually supports. We never use unofficial logins or bypass manufacturer security.</p>
        <div className="grid">
          {BRANDS.map((b) => (
            <article key={b.id} className="card">
              <h2 style={{ margin: 0 }}>{b.name} <span className="badge">{statusLabel(b.status)}</span></h2>
              <p>{b.notes}</p>
              {b.requirements.length > 0 && <><strong>What you need</strong><ul>{b.requirements.map((r) => <li key={r}>{r}</li>)}</ul></>}
              {b.docsUrl && <p><a href={b.docsUrl} rel="noopener noreferrer">Manufacturer documentation</a></p>}
            </article>
          ))}
        </div>
      </main>
    </>
  );
}
