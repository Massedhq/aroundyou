import { router } from "expo-router";
import { Badge, Button, Card, Row, Screen, Text } from "@/components/ui";
import { Empty, ErrorState, Loading } from "@/components/states";
import { useApi } from "@/hooks/useApi";

type Cam = { id: string; name: string; room: string | null; status: string; privacyMode: boolean; capabilities: string[]; isOwner: boolean; batteryPct: number | null };
type Bridge = { id: string; name: string; lastSeenAt: string | null };

export default function Cameras() {
  const cams = useApi<Cam[]>("/api/cameras", { pollMs: 60_000 });
  const bridges = useApi<Bridge[]>("/api/bridges");
  if (cams.loading && !cams.data) return <Screen><Loading /></Screen>;
  if (cams.error) return <Screen><ErrorState message={cams.error} onRetry={cams.reload} /></Screen>;
  const online = (b: Bridge) => b.lastSeenAt && Date.now() - Date.parse(b.lastSeenAt) < 5 * 60_000;
  return (
    <Screen>
      {(bridges.data ?? []).length === 0 ? (
        <Empty title="Start with a Home Bridge" body="The Home Bridge is free software you run on an always-on computer or NAS at home. It finds your cameras, records locally (no subscription), and relays live view securely — no ports opened to the internet."
          action={{ label: "Set up Home Bridge", onPress: () => router.push("/cameras/bridge") }} />
      ) : (bridges.data ?? []).map((b) => <Card key={b.id}><Row><Text v="heading">{b.name}</Text><Badge label={online(b) ? "Online" : "Offline"} tone={online(b) ? "good" : "warn"} /></Row></Card>)}
      {(cams.data ?? []).length === 0 ? <Empty title="No cameras yet" body="Add cameras you already own. We'll show what each one actually supports." /> :
        (cams.data ?? []).map((c) => (
          <Card key={c.id} onPress={() => router.push(`/cameras/${c.id}`)} label={`Open ${c.name}`}>
            <Row><Text v="heading">{c.name}</Text><Badge label={c.privacyMode ? "Privacy mode" : c.status} tone={c.privacyMode ? "neutral" : c.status === "online" ? "good" : "warn"} />{!c.isOwner && <Badge label="Shared with you" />}</Row>
            <Text muted>{c.room ?? ""}{c.batteryPct != null ? ` · 🔋 ${c.batteryPct}%` : ""} · {c.capabilities.length ? `${c.capabilities.length} verified features` : "Waiting for Home Bridge to verify"}</Text>
          </Card>
        ))}
      <Button title="Add camera" onPress={() => router.push("/cameras/add")} />
      <Row>
        <Button kind="secondary" title="Properties" onPress={() => router.push("/cameras/properties")} />
        <Button kind="secondary" title="Automations" onPress={() => router.push("/cameras/automations")} />
        <Button kind="secondary" title="Storage" onPress={() => router.push("/cameras/storage")} />
      </Row>
    </Screen>
  );
}
