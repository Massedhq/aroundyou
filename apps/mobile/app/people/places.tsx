import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import * as Location from "expo-location";
import { Button, Card, Field, Row, Screen, Text } from "@/components/ui";
import { Empty } from "@/components/states";
import { useApi } from "@/hooks/useApi";
import { api } from "@/services/api";

type Fence = { id: string; name: string; lat: number; lng: number; radiusM: number; notifyOnArrive: boolean; notifyOnLeave: boolean };

/** Saved places with arrival/departure alerts (geofences). Alerts only fire for members who share with the circle. */
export default function Places() {
  const { circleId } = useLocalSearchParams<{ circleId: string }>();
  const fences = useApi<Fence[]>(`/api/circles/${circleId}/geofences`);
  const [name, setName] = useState(""); const [radius, setRadius] = useState(150);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <Screen>
      <Text v="title" role="header">Places & alerts</Text>
      {(fences.data ?? []).length === 0 ? <Empty title="No places yet" body="Add Home, School or Work to get arrival and departure alerts." /> :
        (fences.data ?? []).map((f) => <Card key={f.id}><Text v="heading">{f.name}</Text><Text muted>{Math.round(f.radiusM)} m radius · {[f.notifyOnArrive && "arrivals", f.notifyOnLeave && "departures"].filter(Boolean).join(" & ")}</Text>
          <Button kind="ghost" title="Delete" onPress={async () => { await api.del(`/api/geofences/${f.id}`); fences.reload(); }} /></Card>)}
      <Text v="heading">Add a place at your current location</Text>
      <Field label="Name" value={name} onChangeText={setName} placeholder="Home, School, Work…" />
      <Row>{[100, 150, 300, 500].map((r) => <Button key={r} kind={radius === r ? "primary" : "secondary"} title={`${r} m`} onPress={() => setRadius(r)} />)}</Row>
      {msg && <Text role="alert">{msg}</Text>}
      <Button title="Add place" disabled={!name} onPress={async () => {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status !== "granted") { setMsg("Location permission is needed to place it here."); return; }
        const l = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
        await api.post("/api/geofences", { circleId, name, center: { lat: l.coords.latitude, lng: l.coords.longitude }, radiusMeters: radius, notifyOnArrive: true, notifyOnLeave: true });
        setName(""); fences.reload();
      }} />
    </Screen>
  );
}
