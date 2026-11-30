import { useEffect, useState } from "react";
import * as Location from "expo-location";
import { Badge, Button, Card, Row, Screen, Text } from "@/components/ui";
import { Empty, Loading } from "@/components/states";
import { api } from "@/services/api";
import { label } from "../(tabs)/index";

type Report = { id: string; type: string; distanceM: number; confidence: string; confirmations: number; createdAt: string; disclaimer?: string; note: string | null };
type Traffic = { id: string; kind: string; description: string; severity: string; sourceId: string };

export default function Nearby() {
  const [reports, setReports] = useState<Report[] | null>(null);
  const [traffic, setTraffic] = useState<Traffic[]>([]);
  const load = async () => {
    const l = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    const q = `lat=${l.coords.latitude.toFixed(3)}&lng=${l.coords.longitude.toFixed(3)}`;
    setReports(await api.get<Report[]>(`/api/reports?${q}&radiusM=20000`));
    setTraffic(await api.get<Traffic[]>(`/api/traffic?${q}`).catch(() => []));
  };
  useEffect(() => { load(); }, []);
  if (!reports) return <Screen><Loading /></Screen>;
  return (
    <Screen>
      <Text v="title" role="header">Nearby road activity</Text>
      {reports.length === 0 && traffic.length === 0 && <Empty title="All quiet" body="No community reports or DOT incidents within 20 km." />}
      {traffic.map((t) => <Card key={t.id}><Row><Text v="heading">{t.kind}</Text><Badge label={t.severity} /></Row><Text muted>{t.description}</Text><Text muted>Source: {t.sourceId} (official feed)</Text></Card>)}
      {reports.map((r) => (
        <Card key={r.id}>
          <Row><Text v="heading">{label(r.type)}</Text><Badge label={`${r.confidence} confidence`} tone={r.confidence === "high" ? "good" : "neutral"} /></Row>
          <Text muted>{(r.distanceM / 1609).toFixed(1)} mi · {r.confirmations} confirmations{r.note ? ` · “${r.note}”` : ""}</Text>
          {r.disclaimer && <Text muted>{r.disclaimer}</Text>}
          <Row>
            <Button kind="secondary" title="Still there" onPress={async () => { await api.post(`/api/reports/${r.id}/vote`, { vote: "still_there" }); load(); }} />
            <Button kind="ghost" title="Not there" onPress={async () => { await api.post(`/api/reports/${r.id}/vote`, { vote: "not_there" }); load(); }} />
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
