import { SiteNav } from "@/components/Nav";
import { ForgotForm } from "@/components/AuthForms";
export const metadata = { title: "Reset password" };
export default function Page() {
  return (<><SiteNav /><main id="main" className="container auth card"><h1>Reset your password</h1><ForgotForm /></main></>);
}
