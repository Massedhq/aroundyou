import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Linking, Platform, Switch } from "react-native";
import * as Location from "expo-location";
import { Badge, Button, Card, Row, Screen, Text } from "@/components/ui";
import { api } from "@/services/api";
import { flushQueue, startTracking, stopTracking, trackingStatus, type TrackingStatus } from "@/services/location-task";

/**
 * The ONLY place a user turns their own sharing on. Explains background
 * location before asking for it, and shows exactly what the circle sees.
 */
export default function Sharing() {
  const { circleId } = useLocalSearchParams<{ circleId: string }>();
  const [precision, setPrecision] = useState<"precise" | "approximate" | "paused">("paused");
  const [speed, setSpeed] = useState(false); const [battery, setBattery] = useState(true); const [history, setHistory] = useState(false);
  const [hours, setHours] = useState<number | null>(null);
  const [status, setStatus] = useState<TrackingStatus | null>(null);
  useEffect(() => { trackingStatus().then(setStatus); }, []);

  const save = async (p = precision) => {
    await api.put("/api/sharing", { circleId, precision: p, shareSpeed: speed, shareBattery: battery, expiresAt: hours ? new Date(Date.now() + hours * 3600_000).toISOString() : null });
    await api.put(`/api/circles/${circleId}/history-consent`, { consent: history });
    if (p === "paused") return;
    const fg = await Location.requestForegroundPermissionsAsync();
    if (fg.status !== "granted") { setStatus("denied"); return; }
    const bg = await Location.requestBackgroundPermissionsAsync();
    if (bg.status === "granted") await startTracking();
    setStatus(await trackingStatus());
    await flushQueue();
  };

  return (
    <Screen>
      <Text v="title" role="header">Your location sharing</Text>
      <Row>{(["precise", "approximate", "paused"] as const).map((p) => <Button key={p} kind={precision === p ? "primary" : "secondary"} title={p === "paused" ? "Paused" : p[0]!.toUpperCase() + p.slice(1)} onPress={() => setPrecision(p)} />)}</Row>
      <Text muted>{precision === "precise" ? "Your circle sees your exact position and street." : precision === "approximate" ? "Your circle sees roughly where you are (about 1 km), no street address." : "Your circle can't see you. Arrival/departure alerts stop too."}</Text>
      {precision !== "paused" && (
        <Card>
          <Row><Text>Share driving speed</Text><Switch value={speed} onValueChange={setSpeed} accessibilityLabel="Share driving speed" /></Row>
          <Row><Text>Share battery level</Text><Switch value={battery} onValueChange={setBattery} accessibilityLabel="Share battery level" /></Row>
          <Row><Text>Let admins see my location history</Text><Switch value={history} onValueChange={setHistory} accessibilityLabel="Share location history" /></Row>
          <Text v="heading">Stop sharing automatically</Text>
          <Row>{[null, 1, 8, 24].map((h) => <Button key={String(h)} kind={hours === h ? "primary" : "secondary"} title={h === null ? "Never" : `${h} h`} onPress={() => setHours(h)} />)}</Row>
        </Card>
      )}
      {precision !== "paused" && (
        <Card>
          <Text v="heading">Background updates</Text>
          <Text muted>{Platform.OS === "ios" ? "To keep your circle updated when the app is closed, choose “Allow While Using App”, then later “Change to Always Allow”. You'll see a blue location indicator." : "Android shows a persistent “Sharing your location” notification while this is on. Choose “Allow all the time” on the next screen."}</Text>
          <Text muted>Sharing stops if you force-quit the app or remove location permission.</Text>
          {status && <Badge label={status === "on" ? "Background sharing on" : status === "needs_always_permission" ? "Only while app is open" : status === "denied" ? "Location denied" : status === "services_off" ? "Location services off" : "Off"} tone={status === "on" ? "good" : "warn"} />}
          {(status === "denied" || status === "needs_always_permission") && <Button kind="ghost" title="Open Settings" onPress={() => Linking.openSettings()} />}
        </Card>
      )}
      <Button title="Save" onPress={() => save()} />
      {precision === "paused" && <Button kind="ghost" title="Stop all background location" onPress={async () => { await stopTracking(); setStatus(await trackingStatus()); }} />}
    </Screen>
  );
}
