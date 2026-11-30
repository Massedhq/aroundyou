import { useState } from "react";
import { Switch } from "react-native";
import { Badge, Button, Card, Row, Screen, Text } from "@/components/ui";
import { Empty } from "@/components/states";
import { useApi } from "@/hooks/useApi";
import { api } from "@/services/api";

type Rule = { id: string; name: string; enabled: boolean; trigger: { kind: string }; actions: Array<{ kind: string }> };
type Cam = { id: string; name: string; isOwner: boolean };

/** Opt-in, editable, removable automation rules. */
export default function Automations() {
  const rules = useApi<Rule[]>("/api/automations");
  const cams = useApi<Cam[]>("/api/cameras");
  const [busy, setBusy] = useState(false);
  const owned = (cams.data ?? []).filter((c) => c.isOwner);
  const template = async (kind: "doorbell" | "offline" | "storage") => {
    setBusy(true);
    try {
      const cam = owned[0];
      if (kind === "doorbell" && cam) await api.post("/api/automations", { name: `Show ${cam.name} when doorbell rings`, trigger: { kind: "camera_event", cameraId: cam.id, events: ["doorbell"] }, actions: [{ kind: "show_camera", cameraId: cam.id }] });
      if (kind === "offline" && cam) await api.post("/api/automations", { name: `Alert if ${cam.name} goes offline`, trigger: { kind: "camera_offline", cameraId: cam.id }, actions: [{ kind: "notify", message: `${cam.name} is offline` }] });
      if (kind === "storage") await api.post("/api/automations", { name: "Storage almost full", trigger: { kind: "storage_threshold", pct: 90 }, actions: [{ kind: "notify", message: "Recording storage is 90% full" }] });
      rules.reload();
    } finally { setBusy(false); }
  };
  return (
    <Screen>
      <Text v="title" role="header">Home automation</Text>
      <Text muted>Location-based rules only use people who are sharing with you, and only while they share.</Text>
      {(rules.data ?? []).length === 0 ? <Empty title="No automations" body="Start from a template below." /> : (rules.data ?? []).map((r) => (
        <Card key={r.id}>
          <Row><Text v="heading">{r.name}</Text><Badge label={r.trigger.kind.replace("_", " ")} /></Row>
          <Row><Text>Enabled</Text><Switch value={r.enabled} onValueChange={async (v) => { await api.patch(`/api/automations/${r.id}`, { enabled: v }); rules.reload(); }} accessibilityLabel={`Enable ${r.name}`} />
            <Button kind="ghost" title="Delete" onPress={async () => { await api.del(`/api/automations/${r.id}`); rules.reload(); }} /></Row>
        </Card>
      ))}
      <Text v="heading">Templates</Text>
      <Button kind="secondary" title="Doorbell → show camera" disabled={!owned.length || busy} onPress={() => template("doorbell")} />
      <Button kind="secondary" title="Camera offline → alert me" disabled={!owned.length || busy} onPress={() => template("offline")} />
      <Button kind="secondary" title="Storage 90% → alert me" disabled={busy} onPress={() => template("storage")} />
    </Screen>
  );
}
