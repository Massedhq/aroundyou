import Link from "next/link";
import { Wordmark } from "./Logo";

export function SiteNav({ signedIn = false }: { signedIn?: boolean }) {
  return (
    <header className="container nav">
      <Link href="/" aria-label="Around You home"><Wordmark /></Link>
      <nav aria-label="Main" style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <Link className="btn" href="/compatibility">Camera compatibility</Link>
        <Link className="btn" href="/help">Help</Link>
        {signedIn ? <Link className="btn primary" href="/dashboard">Open app</Link> : <><Link className="btn" href="/login">Sign in</Link><Link className="btn primary" href="/register">Create account</Link></>}
      </nav>
    </header>
  );
}
