import { useState } from "react";
import { Button, Card, Row, Screen, Text } from "@/components/ui";
import { api } from "@/services/api";
import { useSession } from "@/hooks/useSession";

const ALL = ["sos", "people", "driving", "road", "cameras", "activity", "shortcuts"];
const LABEL: Record<string, string> = { sos: "SOS button", people: "People", driving: "My driving status", road: "Road activity", cameras: "Cameras", activity: "Recent activity", shortcuts: "Quick navigation" };

export default function DashboardLayout() {
  const { me, refresh } = useSession();
  const [order, setOrder] = useState<string[]>((me?.profile as { dashboardLayout?: string[] } | null)?.dashboardLayout ?? ALL);
  const move = (i: number, d: -1 | 1) => { const o = [...order]; const j = i + d; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j]!, o[i]!]; setOrder(o); };
  return (
    <Screen>
      <Text v="title" role="header">Home screen</Text>
      {order.map((k, i) => (
        <Card key={k}><Row><Text style={{ flex: 1 }}>{LABEL[k]}</Text>
          <Button kind="ghost" title="↑" a11yHint={`Move ${LABEL[k]} up`} onPress={() => move(i, -1)} />
          <Button kind="ghost" title="↓" a11yHint={`Move ${LABEL[k]} down`} onPress={() => move(i, 1)} />
          <Button kind="ghost" title="Hide" onPress={() => setOrder(order.filter((x) => x !== k))} /></Row></Card>
      ))}
      {ALL.filter((k) => !order.includes(k)).map((k) => <Button key={k} kind="secondary" title={`Show ${LABEL[k]}`} onPress={() => setOrder([...order, k])} />)}
      <Button title="Save" onPress={async () => { await api.patch("/api/me", { dashboardLayout: order }); await refresh(); }} />
    </Screen>
  );
}
