import type React from "react";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import * as Location from "expo-location";
import { classifyMotion, mpsToMph } from "@around-you/location-engine";
import { Badge, Button, Card, Row, Screen, Text } from "@/components/ui";
import { Empty, Offline } from "@/components/states";
import { useApi } from "@/hooks/useApi";
import { useSession } from "@/hooks/useSession";
import { connectRealtime } from "@/services/realtime";

type Circle = { id: string; name: string };
type Member = { userId: string; displayName: string; isMe: boolean; freshness?: string; location: null | { motion: string; speedMps: number | null; battery: number | null; address: string | null; recordedAt: string } };
type Report = { id: string; type: string; distanceM: number; confidence: string; disclaimer?: string };
type Cam = { id: string; name: string; status: string };
type Notif = { id: string; type: string; title: string; body: string; priority: string; createdAt: string };

/** Sections are user-orderable (stored in profile.dashboardLayout). */
const DEFAULT_ORDER = ["sos", "people", "driving", "road", "cameras", "activity", "shortcuts"];

export default function Home() {
  const { me } = useSession();
  const f = me?.profile?.enabledFeatures ?? { people: true, drive: true, cameras: true, safety: true };
  const circles = useApi<Circle[]>(f.people ? "/api/circles" : null);
  const first = circles.data?.[0]?.id;
  const members = useApi<Member[]>(first ? `/api/circles/${first}/members` : null, { pollMs: 60_000 });
  const cams = useApi<Cam[]>(f.cameras ? "/api/cameras" : null);
  const notifs = useApi<Notif[]>("/api/notifications?limit=8");
  const [pos, setPos] = useState<Location.LocationObject | null>(null);
  const reports = useApi<Report[]>(f.drive && pos ? `/api/reports?lat=${pos.coords.latitude.toFixed(3)}&lng=${pos.coords.longitude.toFixed(3)}&radiusM=15000` : null);

  useEffect(() => {
    let sub: Location.LocationSubscription | null = null;
    Location.getForegroundPermissionsAsync().then(async (p) => {
      if (p.status !== "granted") return;
      sub = await Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced, timeInterval: 5000, distanceInterval: 10 }, setPos);
    });
    const off = connectRealtime((e) => { if (e.kind === "location") members.reload(); if (e.kind === "notification") notifs.reload(); });
    return () => { sub?.remove(); off(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const speed = pos?.coords.speed != null && pos.coords.speed >= 0 ? pos.coords.speed : null;
  const motion = classifyMotion(speed);
  const others = (members.data ?? []).filter((m) => !m.isMe);

  const sections: Record<string, React.ReactElement | null> = {
    sos: f.safety ? <Button key="sos" kind="danger" title="SOS" icon="✚" a11yHint="Opens the SOS screen with a short countdown you can cancel" onPress={() => router.push("/safety/sos")} /> : null,
    people: f.people ? (
      <Card key="people" onPress={() => router.push("/(tabs)/people")} label="Open People">
        <Text v="heading">People</Text>
        {members.offline ? <Offline /> : others.length === 0 ? <Text muted>No one is sharing with you yet.</Text> : others.slice(0, 4).map((m) => (
          <Row key={m.userId}>
            <Text style={{ fontWeight: "700" }}>{m.displayName}</Text>
            {m.location ? <Badge label={m.freshness ?? "?"} tone={m.freshness === "live" ? "good" : "warn"} /> : <Badge label="not sharing" />}
            {m.location?.motion === "driving" && m.location.speedMps != null ? <Text muted>{Math.round(mpsToMph(m.location.speedMps))} mph</Text> : null}
            {m.location?.battery != null ? <Text muted>🔋 {Math.round(m.location.battery * 100)}%</Text> : null}
          </Row>
        ))}
      </Card>
    ) : null,
    driving: f.drive ? (
      <Card key="driving"><Text v="heading">You</Text>
        <Text muted>{pos ? `${motion === "unknown" ? "Location on" : motion}${speed != null && motion === "driving" ? ` · ${Math.round(mpsToMph(speed))} mph` : ""} · ±${Math.round(pos.coords.accuracy ?? 0)} m` : "Location off — turn it on for driving status."}</Text></Card>
    ) : null,
    road: f.drive ? (
      <Card key="road" onPress={() => router.push("/drive/nearby")} label="Nearby road activity">
        <Text v="heading">Nearby road activity</Text>
        {!pos ? <Text muted>Needs your location.</Text> : (reports.data ?? []).length === 0 ? <Text muted>No reports within 15 km.</Text> :
          (reports.data ?? []).slice(0, 4).map((r) => <Text key={r.id}>{label(r.type)} · {(r.distanceM / 1609).toFixed(1)} mi · {r.confidence} confidence</Text>)}
        <Text muted>Community reports, not verified. Live traffic speeds aren't included.</Text>
      </Card>
    ) : null,
    cameras: f.cameras ? (
      <Card key="cameras" onPress={() => router.push("/(tabs)/cameras")} label="Open Cameras">
        <Text v="heading">Cameras</Text>
        {(cams.data ?? []).length === 0 ? <Text muted>No cameras connected.</Text> : (cams.data ?? []).slice(0, 4).map((c) => <Row key={c.id}><Text>{c.name}</Text><Badge label={c.status} tone={c.status === "online" ? "good" : "warn"} /></Row>)}
      </Card>
    ) : null,
    activity: (
      <Card key="activity" onPress={() => router.push("/notifications")} label="Open activity">
        <Text v="heading">Recent activity</Text>
        {(notifs.data ?? []).length === 0 ? <Text muted>Nothing yet.</Text> : (notifs.data ?? []).slice(0, 5).map((n) => (
          <View key={n.id} accessibilityLiveRegion={n.priority === "critical" ? "assertive" : "none"}>
            <Text style={{ fontWeight: "700" }}>{n.priority === "critical" ? "⚠︎ " : ""}{n.title}</Text><Text muted>{n.body}</Text>
          </View>
        ))}
      </Card>
    ),
    shortcuts: f.drive ? (
      <Card key="shortcuts"><Text v="heading">Quick navigation</Text>
        <Row><Button kind="secondary" title="Home" onPress={() => router.push({ pathname: "/drive/search", params: { preset: "home" } })} />
          <Button kind="secondary" title="Work" onPress={() => router.push({ pathname: "/drive/search", params: { preset: "work" } })} />
          <Button kind="secondary" title="Search" onPress={() => router.push("/drive/search")} /></Row></Card>
    ) : null,
  };
  const order = (me?.profile as { dashboardLayout?: string[] } | null)?.dashboardLayout ?? DEFAULT_ORDER;
  const shown = order.map((k) => sections[k]).filter(Boolean);
  return <Screen>{shown.length ? shown : <Empty title="Nothing turned on" body="Enable features in Settings." />}<Button kind="ghost" title="Customize home" onPress={() => router.push("/settings/dashboard")} /></Screen>;
}

export const label = (t: string) => ({ police: "Police reported", accident: "Accident", construction: "Construction", congestion: "Heavy traffic", road_closed: "Road closed", object_on_road: "Object on road", flooding: "Flooding", hazard: "Hazard", disabled_vehicle: "Stalled vehicle", weather_hazard: "Weather hazard" } as Record<string, string>)[t] ?? t;
