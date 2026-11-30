import { router } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { classifyFreshness, mpsToMph } from "@around-you/location-engine";
import { AroundMap } from "@/components/Map";
import { Badge, Button, Card, Row, Screen, Text, PageTitle } from "@/components/ui";
import { Empty, ErrorState, Loading, Offline, PermissionDenied } from "@/components/states";
import { useApi } from "@/hooks/useApi";
import { trackingStatus, type TrackingStatus } from "@/services/location-task";

type Circle = { id: string; name: string; kind: string; role: string; memberCount: number };
type Member = { userId: string; displayName: string; isMe: boolean; role: string; sharing: string; hiddenReason?: string; freshness?: string;
  location: null | { lat: number; lng: number; accuracyM: number; address: string | null; motion: string; speedMps: number | null; battery: number | null; isCharging: boolean | null; recordedAt: string } };

const ago = (iso: string) => { const s = (Date.now() - Date.parse(iso)) / 1000; return s < 90 ? "now" : s < 3600 ? `${Math.round(s / 60)}m ago` : `${Math.round(s / 3600)}h ago`; };

export default function People() {
  const circles = useApi<Circle[]>("/api/circles");
  const [active, setActive] = useState<string | null>(null);
  const cid = active ?? circles.data?.[0]?.id ?? null;
  const members = useApi<Member[]>(cid ? `/api/circles/${cid}/members` : null, { pollMs: 30_000 });
  const [status, setStatus] = useState<TrackingStatus | null>(null);
  useEffect(() => { trackingStatus().then(setStatus); }, []);

  if (circles.loading && !circles.data) return <Screen header="brand"><Loading /></Screen>;
  if (circles.error) return <Screen header="brand"><ErrorState message={circles.error} onRetry={circles.reload} /></Screen>;
  if (!circles.data?.length) return (
    <Screen header="brand">
      <Empty title="No circles yet" body="Create a private circle for family or friends, or join one with an invite code. Nobody sees your location until you turn sharing on." />
      <Button title="Create a circle" onPress={() => router.push("/people/circle-new")} />
      <Button kind="secondary" title="Join with a code" onPress={() => router.push("/people/join")} />
    </Screen>
  );
  const me = members.data?.find((m) => m.isMe);
  const pins = (members.data ?? []).filter((m) => m.location && !m.isMe).map((m) => ({ id: m.userId, lat: m.location!.lat, lng: m.location!.lng, label: m.displayName, stale: m.freshness !== "live", onPress: () => router.push(`/people/member/${cid}/${m.userId}`) }));
  return (
    <Screen header="brand">
      <PageTitle icon="users" title="People" subtitle="Family, friends and live location sharing." />
      <Row>{circles.data.map((c) => <Button key={c.id} kind={c.id === cid ? "primary" : "secondary"} title={`${c.name}`} onPress={() => setActive(c.id)} />)}</Row>
      {status === "denied" && <PermissionDenied what="Location" why="Turn on location to see yourself on the map and share with your circle." />}
      {me && (
        <Card onPress={() => router.push({ pathname: "/people/sharing", params: { circleId: cid! } })} label="Your sharing settings">
          <Row><Text v="heading">Your sharing</Text><Badge label={me.sharing === "paused" ? "Paused" : me.sharing} tone={me.sharing === "paused" ? "neutral" : "good"} /></Row>
          <Text muted>{me.sharing === "paused" ? "Your circle can't see you. Tap to start sharing." : status === "on" ? "Updating in the background." : status === "needs_always_permission" ? "Only updates while the app is open — tap to allow background updates." : "Tap to manage."}</Text>
        </Card>
      )}
      {members.offline && <Offline onRetry={members.reload} />}
      <AroundMap pins={pins} height={320} />
      {(members.data ?? []).filter((m) => !m.isMe).map((m) => {
        const fresh = m.location ? classifyFreshness({ recordedAt: m.location.recordedAt, accuracy: m.location.accuracyM }) : "unavailable";
        return (
          <Card key={m.userId} onPress={() => router.push(`/people/member/${cid}/${m.userId}`)} label={`Details for ${m.displayName}`}>
            <Row><Text v="heading">{m.displayName}</Text>
              {m.location ? <Badge label={fresh === "live" ? "Live" : fresh === "delayed" ? "Delayed" : fresh === "inaccurate" ? "Low accuracy" : "Last known"} tone={fresh === "live" ? "good" : "warn"} /> : <Badge label={m.hiddenReason === "sharing_expired" ? "Sharing ended" : "Not sharing"} />}
            </Row>
            {m.location && (
              <View>
                <Text muted>{m.location.address ?? (m.sharing === "approximate" ? "Approximate area" : `${m.location.lat.toFixed(4)}, ${m.location.lng.toFixed(4)}`)} · {ago(m.location.recordedAt)}</Text>
                <Text muted>{m.location.motion}{m.location.motion === "driving" && m.location.speedMps != null ? ` · ${Math.round(mpsToMph(m.location.speedMps))} mph` : ""}{m.location.battery != null ? ` · 🔋 ${Math.round(m.location.battery * 100)}%${m.location.isCharging ? " ⚡︎" : ""}` : ""}</Text>
              </View>
            )}
          </Card>
        );
      })}
      <Row>
        <Button kind="secondary" title="Invite" onPress={() => router.push({ pathname: "/people/invite", params: { circleId: cid! } })} />
        <Button kind="secondary" title="Places & alerts" onPress={() => router.push({ pathname: "/people/places", params: { circleId: cid! } })} />
        <Button kind="secondary" title="My trips" onPress={() => router.push("/people/trips")} />
      </Row>
      <Button kind="ghost" title="New circle" onPress={() => router.push("/people/circle-new")} />
    </Screen>
  );
}
