import { router } from "expo-router";
import { useEffect, useState } from "react";
import * as Location from "expo-location";
import { AroundMap } from "@/components/Map";
import { Button, Card, Row, Screen, Text, PageTitle } from "@/components/ui";
import { PermissionDenied } from "@/components/states";
import { useApi } from "@/hooks/useApi";
import { label } from "./index";

type Place = { id: string; label: string; kind: string; lat: number; lng: number; address: string | null };
type Report = { id: string; type: string; lat: number; lng: number; distanceM: number; confidence: string };

/** Drive works without sharing location with anyone. */
export default function Drive() {
  const [perm, setPerm] = useState<string | null>(null);
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);
  useEffect(() => {
    Location.requestForegroundPermissionsAsync().then(async (p) => {
      setPerm(p.status);
      if (p.status === "granted") { const l = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }); setPos({ lat: l.coords.latitude, lng: l.coords.longitude }); }
    });
  }, []);
  const places = useApi<Place[]>("/api/places");
  const reports = useApi<Report[]>(pos ? `/api/reports?lat=${pos.lat.toFixed(3)}&lng=${pos.lng.toFixed(3)}` : null, { pollMs: 120_000 });
  const pins = (reports.data ?? []).map((r) => ({ id: r.id, lat: r.lat, lng: r.lng, label: label(r.type), color: r.type === "police" ? "#5AA9FF" : "#F5B841" }));
  return (
    <Screen header="brand">
      <PageTitle icon="navigation" title="Drive" subtitle="Navigation, traffic, police and construction." />
      <Button title="Where to?" icon="search" onPress={() => router.push("/drive/search")} />
      {perm === "denied" && <PermissionDenied what="Location" why="Navigation needs your location. It is not shared with anyone unless you separately choose to." />}
      <AroundMap pins={pins} center={pos ?? undefined} height={300} />
      <Row>
        <Button kind="secondary" title="Report" icon="flag" onPress={() => router.push("/drive/report")} />
        <Button kind="secondary" title="Nearby" onPress={() => router.push("/drive/nearby")} />
      </Row>
      <Card>
        <Text v="heading">Saved places</Text>
        {(places.data ?? []).length === 0 ? <Text muted>Save home, work and favorites from search results.</Text> :
          (places.data ?? []).map((p) => <Button key={p.id} kind="ghost" title={`${p.label}${p.address ? ` — ${p.address}` : ""}`} onPress={() => router.push({ pathname: "/drive/route", params: { lat: String(p.lat), lng: String(p.lng), name: p.label } })} />)}
      </Card>
      <Text muted>Routes use typical road speeds from OpenStreetMap data. Live traffic speeds aren't included; construction and closures come from public DOT feeds where available.</Text>
    </Screen>
  );
}
