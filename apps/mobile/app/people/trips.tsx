import { Card, Screen, Text } from "@/components/ui";
import { Empty } from "@/components/states";
import { useApi } from "@/hooks/useApi";

type Trip = { id: string; startedAt: string; endedAt: string | null; distanceM: number; maxSpeedMps: number | null };
export default function Trips() {
  const t = useApi<Trip[]>("/api/trips");
  return (
    <Screen>
      <Text v="title" role="header">Your trips</Text>
      {(t.data ?? []).length === 0 ? <Empty title="No trips yet" body="Drives are detected automatically while location sharing is on." /> :
        (t.data ?? []).map((x) => <Card key={x.id}><Text v="heading">{new Date(x.startedAt).toLocaleString()}</Text>
          <Text muted>{(x.distanceM / 1609).toFixed(1)} mi{x.maxSpeedMps ? ` · top ${Math.round(x.maxSpeedMps * 2.237)} mph` : ""}{x.endedAt ? "" : " · in progress"}</Text></Card>)}
    </Screen>
  );
}
