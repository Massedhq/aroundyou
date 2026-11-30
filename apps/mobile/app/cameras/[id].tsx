import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Switch, View } from "react-native";
import { RTCPeerConnection, RTCView, type MediaStream } from "react-native-webrtc";
import { ApiError } from "@around-you/api-client";
import { profile, visibleControls } from "@around-you/camera-engine";
import type { CameraCapability } from "@around-you/shared-types";
import { Badge, Button, Card, Field, Row, Screen, Text } from "@/components/ui";
import { ErrorState, Loading, Unsupported } from "@/components/states";
import { useApi } from "@/hooks/useApi";
import { api } from "@/services/api";

type Cam = { id: string; name: string; room: string | null; status: string; privacyMode: boolean; capabilities: CameraCapability[]; isOwner: boolean };
type Ev = { id: string; kind: string; occurredAt: string };

/** Live view over WebRTC: phone ⇄ camera-gateway (signaling only) ⇄ Home Bridge (go2rtc). */
export default function CameraDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const cams = useApi<Cam[]>("/api/cameras");
  const events = useApi<Ev[]>(`/api/cameras/${id}/events`);
  const cam = cams.data?.find((c) => c.id === id);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [liveErr, setLiveErr] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const pc = useRef<RTCPeerConnection | null>(null);
  const [shareEmail, setShareEmail] = useState("");

  useEffect(() => () => { pc.current?.close(); }, []);
  if (cams.loading && !cams.data) return <Screen><Loading /></Screen>;
  if (!cam) return <Screen><ErrorState message="Camera not found." /></Screen>;
  const prof = profile(cam.capabilities, ["webrtc"]);
  const controls = visibleControls(prof);

  const startLive = async () => {
    setConnecting(true); setLiveErr(null);
    try {
      const t = await api.post<{ ticket: string; gatewayUrl: string | null }>(`/api/cameras/${id}/live`);
      if (!t.gatewayUrl) throw new Error("Remote live view isn't configured on this server yet. Recording still works at home.");
      const conn = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
      pc.current = conn;
      conn.addTransceiver("video", { direction: "recvonly" });
      if (cam.capabilities.includes("two_way_audio")) conn.addTransceiver("audio", { direction: "recvonly" });
      (conn as unknown as { ontrack: (e: { streams: MediaStream[] }) => void }).ontrack = (e) => { if (e.streams[0]) setStream(e.streams[0]); };
      const offer = await conn.createOffer({});
      await conn.setLocalDescription(offer);
      const r = await fetch(`${t.gatewayUrl}/webrtc`, { method: "POST", headers: { authorization: `Bearer ${t.ticket}`, "content-type": "application/sdp" }, body: offer.sdp });
      if (!r.ok) throw new Error(r.status === 503 ? "Your Home Bridge is offline." : `Live view failed (${r.status}).`);
      await conn.setRemoteDescription({ type: "answer", sdp: await r.text() });
    } catch (e) { setLiveErr(e instanceof ApiError ? e.message : (e as Error).message); pc.current?.close(); }
    finally { setConnecting(false); }
  };

  return (
    <Screen>
      <Row><Text v="title" role="header">{cam.name}</Text><Badge label={cam.privacyMode ? "Privacy mode" : cam.status} tone={cam.status === "online" ? "good" : "warn"} /></Row>
      {cam.privacyMode ? <Unsupported feature="Live view" reason="Privacy mode is on for this camera." /> :
        !cam.capabilities.includes("live_view") ? <Unsupported feature="Live view" reason="Your Home Bridge hasn't verified a working video stream for this camera yet. See troubleshooting." /> : (
        <Card>
          {stream ? <RTCView streamURL={stream.toURL()} style={{ width: "100%", aspectRatio: 16 / 9, backgroundColor: "#000", borderRadius: 14 }} objectFit="contain" accessibilityLabel={`Live video from ${cam.name}`} /> :
            <View style={{ aspectRatio: 16 / 9, backgroundColor: "#000", borderRadius: 14, alignItems: "center", justifyContent: "center" }}><Text style={{ color: "#F6F7F4" }}>{connecting ? "Connecting…" : "Not streaming"}</Text></View>}
          {liveErr && <Text role="alert">{liveErr}</Text>}
          <Row>{stream ? <Button kind="secondary" title="Stop" onPress={() => { pc.current?.close(); setStream(null); }} /> : <Button title="Watch live" loading={connecting} onPress={startLive} />}</Row>
        </Card>
      )}
      {controls.length > 0 && <Card><Text v="heading">Supported controls</Text><Text muted>{controls.join(" · ")}</Text></Card>}
      <Card>
        <Text v="heading">Recent events</Text>
        {(events.data ?? []).length === 0 ? <Text muted>No events yet.</Text> : (events.data ?? []).slice(0, 10).map((e) => <Text key={e.id}>{e.kind} · {new Date(e.occurredAt).toLocaleString()}</Text>)}
        <Button kind="secondary" title="Recordings" onPress={() => router.push(`/cameras/recordings/${id}`)} />
      </Card>
      {cam.isOwner && (
        <Card>
          <Text v="heading">Camera settings</Text>
          <Row><Text>Privacy mode</Text><Switch value={cam.privacyMode} accessibilityLabel="Privacy mode" onValueChange={async (v) => { await api.patch(`/api/cameras/${id}`, { privacyMode: v }); cams.reload(); }} /></Row>
          <Field label="Share with (email)" value={shareEmail} onChangeText={setShareEmail} autoCapitalize="none" keyboardType="email-address" />
          <Button kind="secondary" title="Share as viewer" disabled={!shareEmail} onPress={async () => { const r = await api.post<{ note: string }>(`/api/cameras/${id}/share`, { email: shareEmail, role: "viewer" }); setShareEmail(""); alert(r.note); }} />
          <Button kind="danger" title="Remove camera" onPress={async () => { await api.del(`/api/cameras/${id}`); router.back(); }} />
        </Card>
      )}
    </Screen>
  );
}
