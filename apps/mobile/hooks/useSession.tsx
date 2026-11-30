import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "@/services/api";
import { deviceIdStore, secureTokens } from "@/services/secure-tokens";
import { clearLocationQueue } from "@/services/location-queue";
import { stopTracking } from "@/services/location-task";

type Me = { id: string; email: string; emailVerifiedAt: string | null; mfaEnabledAt: string | null;
  profile: { displayName: string; enabledFeatures: { people: boolean; drive: boolean; cameras: boolean; safety: boolean } | null; countryCode: string | null } | null };
interface Ctx { me: Me | null; ready: boolean; refresh: () => Promise<void>; signIn: (r: { accessToken: string; refreshToken: string; deviceId: string }) => Promise<void>; signOut: () => Promise<void> }
const C = createContext<Ctx | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);
  const refresh = async () => {
    if (!(await secureTokens.getRefresh())) { setMe(null); return; }
    try { setMe(await api.get<Me>("/api/me")); } catch { setMe(null); }
  };
  useEffect(() => { refresh().finally(() => setReady(true)); }, []);
  const v: Ctx = {
    me, ready, refresh,
    async signIn(r) { await secureTokens.set({ accessToken: r.accessToken, refreshToken: r.refreshToken }); await deviceIdStore.set(r.deviceId); await refresh(); },
    async signOut() {
      await api.post("/api/auth/logout").catch(() => {});
      await stopTracking().catch(() => {});
      await Promise.all([secureTokens.clear(), deviceIdStore.clear(), clearLocationQueue()]);
      setMe(null);
    },
  };
  return <C.Provider value={v}>{children}</C.Provider>;
}
export const useSession = () => { const c = useContext(C); if (!c) throw new Error("SessionProvider missing"); return c; };
