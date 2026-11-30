import { useState } from "react";
import { Switch } from "react-native";
import type { NotificationType } from "@around-you/shared-types";
import { Card, Row, Screen, Text } from "@/components/ui";
import { api } from "@/services/api";

const TYPES: Array<[NotificationType, string]> = [["arrival", "Arrivals"], ["departure", "Departures"], ["speed_alert", "Speed alerts"], ["low_battery", "Low battery"], ["camera_motion", "Camera motion"], ["doorbell", "Doorbell"], ["package", "Packages"], ["camera_offline", "Camera offline"], ["road_hazard", "Road hazards"], ["traffic_report", "Traffic reports"]];

export default function NotificationPrefs() {
  const [on, setOn] = useState<Record<string, boolean>>(Object.fromEntries(TYPES.map(([t]) => [t, true])));
  const [quiet, setQuiet] = useState(false);
  return (
    <Screen>
      <Text v="title" role="header">Notifications</Text>
      <Card><Text v="heading">Emergency alerts</Text><Text muted>SOS and missed check-ins are always delivered with sound and vibration. They can't be turned off.</Text></Card>
      {TYPES.map(([t, l]) => (
        <Row key={t}><Text style={{ flex: 1 }}>{l}</Text>
          <Switch value={on[t]} accessibilityLabel={l} onValueChange={async (v) => { setOn({ ...on, [t]: v }); await api.put("/api/notifications/preferences", { type: t, scopeKind: "global", scopeId: null, push: v, inApp: true, vibrate: v }); }} /></Row>
      ))}
      <Text muted>Mute a specific person or camera from their detail screen.</Text>
      <Card><Row><Text style={{ flex: 1 }}>Quiet hours (10 pm – 7 am)</Text><Switch value={quiet} onValueChange={async (v) => { setQuiet(v); await api.put("/api/notifications/quiet-hours", { enabled: v, startMinute: 1320, endMinute: 420, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }); }} /></Row>
        <Text muted>Doorbell and security alerts still come through.</Text></Card>
    </Screen>
  );
}
