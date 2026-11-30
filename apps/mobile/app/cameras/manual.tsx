import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ApiError } from "@around-you/api-client";
import { RTSP_PATH_HINTS, isPrivateLanHost } from "@around-you/camera-engine";
import { Button, Field, Row, Screen, Text } from "@/components/ui";
import { Empty } from "@/components/states";
import { useApi } from "@/hooks/useApi";
import { api } from "@/services/api";

type Bridge = { id: string; name: string }; type Prop = { id: string; name: string };

export default function ManualCamera() {
  const { brand } = useLocalSearchParams<{ brand?: string }>();
  const bridges = useApi<Bridge[]>("/api/bridges");
  const props = useApi<Prop[]>("/api/properties");
  const hints = RTSP_PATH_HINTS[brand ?? ""] ?? [];
  const [f, setF] = useState({ name: "", room: "", host: "", port: "554", path: hints[0] ?? "", username: "", password: "", method: "rtsp" as "rtsp" | "onvif" });
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  if (bridges.data && !bridges.data.length) return <Screen><Empty title="Set up a Home Bridge first" body="Cameras on your network are reached through your Home Bridge." action={{ label: "Set up Home Bridge", onPress: () => router.replace("/cameras/bridge") }} /></Screen>;
  const hostOk = !f.host || isPrivateLanHost(f.host);
  return (
    <Screen>
      <Text v="title" role="header">Connect camera</Text>
      <Text muted>Enable RTSP or ONVIF in your camera's own app first. Credentials are encrypted and only sent to your Home Bridge.</Text>
      <Row><Button kind={f.method === "rtsp" ? "primary" : "secondary"} title="RTSP" onPress={() => setF({ ...f, method: "rtsp", port: "554" })} /><Button kind={f.method === "onvif" ? "primary" : "secondary"} title="ONVIF" onPress={() => setF({ ...f, method: "onvif", port: "80" })} /></Row>
      <Field label="Camera name" value={f.name} onChangeText={(v) => setF({ ...f, name: v })} placeholder="Front door" />
      <Field label="Room (optional)" value={f.room} onChangeText={(v) => setF({ ...f, room: v })} />
      <Field label="Camera IP address" value={f.host} onChangeText={(v) => setF({ ...f, host: v.trim() })} keyboardType="numbers-and-punctuation" autoCapitalize="none" error={hostOk ? null : "Use the camera's local address (e.g. 192.168.1.40). Public addresses aren't allowed."} />
      <Field label="Port" value={f.port} onChangeText={(v) => setF({ ...f, port: v })} keyboardType="number-pad" />
      {f.method === "rtsp" && <Field label={`Stream path${hints.length ? ` (usually ${hints.join(" or ")})` : ""}`} value={f.path} onChangeText={(v) => setF({ ...f, path: v })} autoCapitalize="none" />}
      <Field label="Camera username" value={f.username} onChangeText={(v) => setF({ ...f, username: v })} autoCapitalize="none" />
      <Field label="Camera password" value={f.password} onChangeText={(v) => setF({ ...f, password: v })} secureTextEntry />
      {err && <Text role="alert">{err}</Text>}
      <Button title="Add camera" loading={busy} disabled={!f.name || !f.host || !hostOk || !bridges.data?.[0]} onPress={async () => {
        setBusy(true); setErr(null);
        try {
          let propertyId = props.data?.[0]?.id;
          if (!propertyId) propertyId = (await api.post<{ id: string }>("/api/properties", { name: "Home" })).id;
          await api.post("/api/cameras", { propertyId, name: f.name, room: f.room || undefined, method: f.method, host: f.host, port: Number(f.port) || undefined, path: f.path || undefined, username: f.username || undefined, password: f.password || undefined, homeBridgeId: bridges.data![0]!.id });
          router.replace("/(tabs)/cameras");
        } catch (e) { setErr(e instanceof ApiError ? e.message : "Couldn't add camera."); } finally { setBusy(false); }
      }} />
    </Screen>
  );
}
