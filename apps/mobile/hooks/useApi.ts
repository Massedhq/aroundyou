import { useCallback, useEffect, useRef, useState } from "react";
import * as Network from "expo-network";
import { ApiError } from "@around-you/api-client";
import { api } from "@/services/api";

export function useApi<T>(path: string | null, opts: { pollMs?: number } = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(!!path);
  const mounted = useRef(true);
  const load = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try {
      const d = await api.get<T>(path);
      if (mounted.current) { setData(d); setError(null); setOffline(false); }
    } catch (e) {
      const net = await Network.getNetworkStateAsync().catch(() => null);
      if (!mounted.current) return;
      if (net && !net.isInternetReachable) setOffline(true);
      else setError(e instanceof ApiError ? e.message : "Couldn't reach Around You.");
    } finally { if (mounted.current) setLoading(false); }
  }, [path]);
  useEffect(() => {
    mounted.current = true;
    load();
    const id = opts.pollMs ? setInterval(load, opts.pollMs) : null;
    return () => { mounted.current = false; if (id) clearInterval(id); };
  }, [load, opts.pollMs]);
  return { data, error, offline, loading, reload: load, setData };
}
