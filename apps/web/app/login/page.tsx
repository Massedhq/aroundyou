import Link from "next/link";
import { SiteNav } from "@/components/Nav";
import { LoginForm } from "@/components/AuthForms";
export const metadata = { title: "Sign in" };
export default function Page() {
  return (<><SiteNav /><main id="main" className="container auth card"><h1>Sign in</h1><LoginForm /><p className="muted"><Link href="/forgot-password">Forgot password?</Link> · <Link href="/register">Create account</Link></p></main></>);
}
