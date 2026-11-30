import type React from "react";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import * as Location from "expo-location";
import { classifyMotion, mpsToMph } from "@around-you/location-engine";
import { Avatar, Badge, Button, Card, IconTile, ListRow, LivePill, PageTitle, Row, Screen, SectionTitle, Text } from "@/components/ui";
import { CameraThumb } from "@/components/CameraThumb";
import { Empty, Offline } from "@/components/states";
import { useApi } from "@/hooks/useApi";
import { useSession } from "@/hooks/useSession";
import { connectRealtime } from "@/services/realtime";

type Circle = { id: string; name: string };
type Member = { userId: string; displayName: string; avatarUrl: string | null; isMe: boolean; freshness?: string; location: null | { motion: string; speedMps: number | null; battery: number | null; address: string | null; recordedAt: string } };
type Report = { id: string; type: string; distanceM: number; confidence: string };
type Cam = { id: string; name: string; status: string; privacyMode: boolean; permissions: string[] | null };
type Notif = { id: string; type: string; title: string; body: string; priority: string; createdAt: string; readAt: string | null };

/** Sections are user-orderable (stored in profile.dashboardLayout). */
const DEFAULT_ORDER = ["sos", "people", "driving", "road", "cameras", "activity", "shortcuts"];
const greeting = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };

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
    }).catch(() => {});
    const off = connectRealtime((e) => { if (e.kind === "location") members.reload(); if (e.kind === "notification") notifs.reload(); });
    return () => { sub?.remove(); off(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const speed = pos?.coords.speed != null && pos.coords.speed >= 0 ? pos.coords.speed : null;
  const motion = classifyMotion(speed);
  const others = (members.data ?? []).filter((m) => !m.isMe);
  const unread = (notifs.data ?? []).some((n) => !n.readAt);
  const firstName = me?.profile?.displayName?.split(" ")[0];

  const sections: Record<string, React.ReactElement | null> = {
    sos: f.safety ? <Button key="sos" kind="dangerSolid" title="SOS" icon="alert-octagon" a11yHint="Opens the SOS screen with a short countdown you can cancel" onPress={() => router.push("/safety/sos")} /> : null,
    people: f.people ? (
      <Card key="people" onPress={() => router.push("/(tabs)/people")} label="Open People">
        <SectionTitle icon="users" title="Family & friends" />
        {members.offline ? <Offline /> : others.length === 0 ? <Text muted>No one is sharing with you yet.</Text> : others.slice(0, 4).map((m) => (
          <ListRow key={m.userId} title={m.displayName}
            subtitle={m.location ? [m.location.address ?? m.location.motion, m.location.motion === "driving" && m.location.speedMps != null ? `${Math.round(mpsToMph(m.location.speedMps))} mph` : null, m.location.battery != null ? `Battery ${Math.round(m.location.battery * 100)}%` : null].filter(Boolean).join(" · ") : "Not sharing location"}
            left={<Avatar name={m.displayName} uri={m.avatarUrl} />}
            right={m.location ? <LivePill onImage={false} label={m.freshness === "live" ? "Live" : "Last seen"} live={m.freshness === "live"} /> : undefined} />
        ))}
      </Card>
    ) : null,
    driving: f.drive ? (
      <Card key="driving"><ListRow title="Your status" subtitle={pos ? `${motion === "unknown" ? "Location on" : motion[0]!.toUpperCase() + motion.slice(1)}${speed != null && motion === "driving" ? ` · ${Math.round(mpsToMph(speed))} mph` : ""} · ±${Math.round(pos.coords.accuracy ?? 0)} m` : "Location off — turn it on for driving status."} left={<IconTile icon="navigation" size={48} />} /></Card>
    ) : null,
    road: f.drive ? (
      <Card key="road" onPress={() => router.push("/drive/nearby")} label="Nearby road activity">
        <SectionTitle icon="alert-triangle" title="Nearby road activity" />
        {!pos ? <Text muted>Needs your location.</Text> : (reports.data ?? []).length === 0 ? <Text muted>No reports within 9 miles.</Text> :
          (reports.data ?? []).slice(0, 4).map((r) => <Row key={r.id} between><Text style={{ fontWeight: "700" }}>{label(r.type)}</Text><Text muted>{(r.distanceM / 1609).toFixed(1)} mi · {r.confidence}</Text></Row>)}
        <Text muted v="caption">Community reports, not verified. Live traffic speeds aren't included.</Text>
      </Card>
    ) : null,
    cameras: f.cameras ? (
      <Card key="cameras" style={{ padding: 12 }}>
        <SectionTitle icon="video" title="Cameras" action={<Button kind="ghost" compact title="All" onPress={() => router.push("/(tabs)/cameras")} />} />
        {(cams.data ?? []).length === 0 ? <Text muted>No cameras connected.</Text> : (
          <View style={{ flexDirection: "row", gap: 10 }}>
            {(cams.data ?? []).slice(0, 2).map((c) => <CameraThumb key={c.id} id={c.id} name={c.name} status={c.status} privacyMode={c.privacyMode} canView={c.permissions === null || c.permissions.includes("live_view")} />)}
            {(cams.data ?? []).length === 1 && <View style={{ flex: 1 }} />}
          </View>
        )}
      </Card>
    ) : null,
    activity: (
      <Card key="activity" onPress={() => router.push("/notifications")} label="Open activity">
        <SectionTitle icon="bell" title="Recent activity" />
        {(notifs.data ?? []).length === 0 ? <Text muted>Nothing yet.</Text> : (notifs.data ?? []).slice(0, 4).map((n) => (
          <View key={n.id} accessibilityLiveRegion={n.priority === "critical" ? "assertive" : "none"} style={{ gap: 2 }}>
            <Row>{n.priority === "critical" && <Badge tone="bad" label="Urgent" />}<Text style={{ fontWeight: "800" }}>{n.title}</Text></Row>
            <Text muted>{n.body}</Text>
          </View>
        ))}
      </Card>
    ),
    shortcuts: f.drive ? (
      <Card key="shortcuts"><SectionTitle icon="map-pin" title="Quick navigation" />
        <Row>
          <View style={{ flex: 1 }}><Button kind="secondary" compact icon="home" title="Home" onPress={() => router.push({ pathname: "/drive/search", params: { preset: "home" } })} /></View>
          <View style={{ flex: 1 }}><Button kind="secondary" compact icon="briefcase" title="Work" onPress={() => router.push({ pathname: "/drive/search", params: { preset: "work" } })} /></View>
        </Row>
        <Button compact icon="search" title="Where to?" onPress={() => router.push("/drive/search")} />
      </Card>
    ) : null,
  };
  const order = (me?.profile as { dashboardLayout?: string[] } | null)?.dashboardLayout ?? DEFAULT_ORDER;
  const shown = order.map((k) => sections[k]).filter(Boolean);
  return (
    <Screen header="brand" unread={unread}>
      <PageTitle title={`${greeting()}${firstName ? `, ${firstName}` : ""}`} subtitle="Everything that matters, all around you." />
      {shown.length ? shown : <Empty title="Nothing turned on" body="Enable features in Settings." />}
      <Button kind="ghost" compact icon="sliders" title="Customize home" onPress={() => router.push("/settings/dashboard")} />
    </Screen>
  );
}

export const label = (t: string) => ({ police: "Police reported", accident: "Accident", construction: "Construction", congestion: "Heavy traffic", road_closed: "Road closed", object_on_road: "Object on road", flooding: "Flooding", hazard: "Hazard", disabled_vehicle: "Stalled vehicle", weather_hazard: "Weather hazard" } as Record<string, string>)[t] ?? t;
