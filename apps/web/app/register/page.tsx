import { SiteNav } from "@/components/Nav";
import { RegisterForm } from "@/components/AuthForms";
export const metadata = { title: "Create account" };
export default function Page() {
  return (<><SiteNav /><main id="main" className="container auth card"><h1>Create your account</h1><p className="muted">Location sharing stays off until you turn it on.</p><RegisterForm /></main></>);
}
