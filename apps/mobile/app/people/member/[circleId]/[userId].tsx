import { router, useLocalSearchParams } from "expo-router";
import * as Location from "expo-location";
import { mpsToMph, naiveEtaSeconds } from "@around-you/location-engine";
import { AroundMap } from "@/components/Map";
import { Badge, Button, Card, Row, Screen, Text } from "@/components/ui";
import { Loading } from "@/components/states";
import { useApi } from "@/hooks/useApi";
import { api } from "@/services/api";
import { useEffect, useState } from "react";

type Member = { userId: string; displayName: string; role: string; isMe: boolean; sharing: string; freshness?: string; location: null | { lat: number; lng: number; accuracyM: number; address: string | null; motion: string; speedMps: number | null; battery: number | null; recordedAt: string } };
type Pt = { lat: number; lng: number; recordedAt: string };

export default function MemberDetail() {
  const { circleId, userId } = useLocalSearchParams<{ circleId: string; userId: string }>();
  const members = useApi<Member[]>(`/api/circles/${circleId}/members`, { pollMs: 20_000 });
  const m = members.data?.find((x) => x.userId === userId);
  const [history, setHistory] = useState<Pt[] | null>(null); const [histErr, setHistErr] = useState<string | null>(null);
  const [mine, setMine] = useState<{ lat: number; lng: number } | null>(null);
  useEffect(() => { Location.getLastKnownPositionAsync().then((l) => l && setMine({ lat: l.coords.latitude, lng: l.coords.longitude })); }, []);
  if (!m) return <Screen><Loading /></Screen>;
  const eta = m.location && mine ? naiveEtaSeconds(mine, m.location, m.location.speedMps) : null;
  return (
    <Screen>
      <Row><Text v="title" role="header">{m.displayName}</Text><Badge label={m.role} /></Row>
      {!m.location ? <Card><Text muted>{m.displayName} isn't sharing location with this circle right now.</Text></Card> : (
        <>
          <AroundMap pins={[{ id: m.userId, lat: m.location.lat, lng: m.location.lng, label: m.displayName, stale: m.freshness !== "live" }]} center={m.location} />
          <Card>
            <Row><Badge label={m.freshness ?? "?"} tone={m.freshness === "live" ? "good" : "warn"} /><Text muted>±{Math.round(m.location.accuracyM)} m · updated {new Date(m.location.recordedAt).toLocaleTimeString()}</Text></Row>
            {m.location.address && <Text>{m.location.address}</Text>}
            <Text>{m.location.motion}{m.location.speedMps != null && m.location.motion === "driving" ? ` · ${Math.round(mpsToMph(m.location.speedMps))} mph` : ""}{m.location.battery != null ? ` · 🔋 ${Math.round(m.location.battery * 100)}%` : ""}</Text>
            {eta && <Text muted>Rough straight-line ETA to you at current speed: {Math.round(eta / 60)} min</Text>}
          </Card>
          <Button title="Directions to them" onPress={() => router.push({ pathname: "/drive/route", params: { lat: String(m.location!.lat), lng: String(m.location!.lng), name: m.displayName } })} />
        </>
      )}
      <Card>
        <Text v="heading">Location history (24 h)</Text>
        {histErr ? <Text muted>{histErr}</Text> : history ? <Text muted>{history.length} points recorded.</Text> : null}
        <Button kind="secondary" title="Load history" onPress={async () => { try { setHistory(await api.get<Pt[]>(`/api/circles/${circleId}/members/${userId}/history?hours=24`)); setHistErr(null); } catch (e) { setHistErr((e as Error).message); } }} />
        {history && history.length > 1 && <AroundMap pins={history.filter((_, i) => i % Math.ceil(history.length / 30) === 0).map((p, i) => ({ id: String(i), lat: p.lat, lng: p.lng, label: "·", stale: true }))} height={220} showUser={false} />}
      </Card>
      <Row>
        <Button kind="ghost" title="Block" onPress={async () => { await api.post(`/api/blocks/${userId}`); router.back(); }} />
        <Button kind="ghost" title="Report abuse" onPress={async () => { await api.post("/api/abuse-reports", { subjectKind: "user", subjectId: userId, reason: "harassment" }); alert("Thanks. Our team will review this."); }} />
      </Row>
    </Screen>
  );
}
