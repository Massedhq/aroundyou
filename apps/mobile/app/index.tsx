import { Redirect } from "expo-router";
import { Loading } from "@/components/states";
import { useSession } from "@/hooks/useSession";

/** Splash route: decides where to go once the session is restored from secure storage. */
export default function Index() {
  const { me, ready } = useSession();
  if (!ready) return <Loading label="Starting Around You" />;
  if (!me) return <Redirect href="/(auth)/welcome" />;
  if (!me.profile?.enabledFeatures) return <Redirect href="/onboarding/features" />;
  return <Redirect href="/(tabs)" />;
}
