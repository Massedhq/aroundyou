import { useEffect } from "react";
import { Badge, Card, Row, Screen, Text } from "@/components/ui";
import { Empty, Loading } from "@/components/states";
import { useApi } from "@/hooks/useApi";
import { api } from "@/services/api";

type N = { id: string; type: string; title: string; body: string; priority: string; createdAt: string; readAt: string | null };
export default function NotificationCenter() {
  const n = useApi<N[]>("/api/notifications?limit=100");
  useEffect(() => { const unread = (n.data ?? []).filter((x) => !x.readAt).map((x) => x.id); if (unread.length) api.post("/api/notifications/read", { ids: unread }).catch(() => {}); }, [n.data]);
  if (n.loading && !n.data) return <Screen><Loading /></Screen>;
  return (
    <Screen>
      {(n.data ?? []).length === 0 ? <Empty title="No notifications" /> : (n.data ?? []).map((x) => (
        <Card key={x.id} style={x.priority === "critical" ? { borderColor: "#FF5A4E", borderWidth: 3 } : undefined}>
          <Row>{x.priority === "critical" && <Badge label="URGENT" tone="bad" />}<Text v="heading" style={{ fontWeight: x.readAt ? "500" : "800" }}>{x.title}</Text></Row>
          <Text muted>{x.body}</Text><Text muted>{new Date(x.createdAt).toLocaleString()}</Text>
        </Card>
      ))}
    </Screen>
  );
}
