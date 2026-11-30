import { SiteNav } from "@/components/Nav";
import { VerifyEmail } from "@/components/AuthForms";
export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (<><SiteNav /><main id="main" className="container auth card"><h1>Verify your email</h1>{token ? <VerifyEmail token={token} /> : <p className="error">This link is missing its token.</p>}</main></>);
}
