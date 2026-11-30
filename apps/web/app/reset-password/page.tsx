import { SiteNav } from "@/components/Nav";
import { ResetForm } from "@/components/AuthForms";
export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (<><SiteNav /><main id="main" className="container auth card"><h1>Choose a new password</h1>{token ? <ResetForm token={token} /> : <p className="error">This link is missing its token.</p>}</main></>);
}
