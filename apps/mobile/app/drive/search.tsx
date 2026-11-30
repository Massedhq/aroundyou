import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import * as Location from "expo-location";
import { ApiError } from "@around-you/api-client";
import { Button, Card, Field, Screen, Text } from "@/components/ui";
import { api } from "@/services/api";

type Hit = { name: string; address: string; lat: number; lng: number };
type Place = { id: string; label: string; kind: string; lat: number; lng: number };

export default function Search() {
  const { preset } = useLocalSearchParams<{ preset?: string }>();
  const [q, setQ] = useState(""); const [hits, setHits] = useState<Hit[]>([]); const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!preset) return;
    api.get<Place[]>("/api/places").then((ps) => {
      const p = ps.find((x) => x.kind === preset);
      if (p) router.replace({ pathname: "/drive/route", params: { lat: String(p.lat), lng: String(p.lng), name: p.label } });
      else setErr(`No ${preset} saved yet — search for it and tap "Save as ${preset}".`);
    });
  }, [preset]);
  const search = async () => {
    setErr(null);
    const pos = await Location.getLastKnownPositionAsync().catch(() => null);
    try { setHits(await api.get<Hit[]>(`/api/geocode?q=${encodeURIComponent(q)}${pos ? `&lat=${pos.coords.latitude}&lng=${pos.coords.longitude}` : ""}`)); }
    catch (e) { setErr(e instanceof ApiError ? e.message : "Search failed."); }
  };
  return (
    <Screen>
      <Field label="Search address or place" value={q} onChangeText={setQ} returnKeyType="search" onSubmitEditing={search} autoFocus />
      <Button title="Search" onPress={search} disabled={q.trim().length < 2} />
      {err && <Text role="alert">{err}</Text>}
      {hits.map((h, i) => (
        <Card key={i}>
          <Text v="heading">{h.name}</Text><Text muted>{h.address}</Text>
          <Button title="Directions" onPress={() => router.push({ pathname: "/drive/route", params: { lat: String(h.lat), lng: String(h.lng), name: h.name } })} />
          <Button kind="ghost" title={preset ? `Save as ${preset}` : "Save to favorites"} onPress={async () => { await api.post("/api/places", { label: preset ? preset[0]!.toUpperCase() + preset.slice(1) : h.name, kind: preset ?? "favorite", lat: h.lat, lng: h.lng, address: h.address }); router.back(); }} />
        </Card>
      ))}
    </Screen>
  );
}
