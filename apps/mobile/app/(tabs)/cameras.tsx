import { router } from "expo-router";
import { View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Button, Card, IconBadge, PageTitle, Row, Screen, Text } from "@/components/ui";
import { CameraThumb } from "@/components/CameraThumb";
import { Empty, ErrorState, Loading } from "@/components/states";
import { useApi } from "@/hooks/useApi";
import { useTheme } from "@/components/theme";

type Cam = { id: string; name: string; status: string; privacyMode: boolean; permissions: string[] | null };
type Home = { kind: "mine" | "shared"; name: string; city?: string | null; role?: string; ownerId?: string; sharingPaused?: boolean; sharedCameraCount?: number; cameras: Cam[] };
type Bridge = { id: string; name: string; lastSeenAt: string | null };

function pairs<T>(xs: T[]): T[][] { const out: T[][] = []; for (let i = 0; i < xs.length; i += 2) out.push(xs.slice(i, i + 2)); return out; }

/** "Connected homes": your cameras + homes that share cameras with you. */
export default function Cameras() {
  const { t } = useTheme();
  const homes = useApi<{ homes: Home[] }>("/api/households/homes", { pollMs: 60_000 });
  const bridges = useApi<Bridge[]>("/api/bridges");
  const notifs = useApi<Array<{ readAt: string | null }>>("/api/notifications?limit=20");
  const unread = (notifs.data ?? []).some((n) => !n.readAt);
  if (homes.loading && !homes.data) return <Screen header="brand"><Loading /></Screen>;
  if (homes.error) return <Screen header="brand"><ErrorState message={homes.error} onRetry={homes.reload} /></Screen>;
  const list = homes.data?.homes ?? [];
  const mine = list.find((h) => h.kind === "mine");
  const noBridge = bridges.data && bridges.data.length === 0;

  return (
    <Screen header="brand" unread={unread}>
      <PageTitle icon="home" title="Connected homes" subtitle="View and manage cameras from your homes and shared family households." />
      {noBridge && (mine?.cameras.length ?? 0) === 0 && (
        <Empty title="Connect your cameras" body="Install the free Home Bridge on an always-on computer at home. It finds your cameras and records locally — no subscription."
          action={{ label: "Set up Home Bridge", onPress: () => router.push("/cameras/bridge") }} />
      )}
      {list.map((h, i) => {
        const paused = h.kind === "shared" && h.sharingPaused;
        const subtitle = h.kind === "mine"
          ? `${h.cameras.length} ${h.cameras.length === 1 ? "camera" : "cameras"} · Owner`
          : paused ? "Camera sharing temporarily paused" : `${h.cameras.length} shared ${h.cameras.length === 1 ? "camera" : "cameras"}${h.city ? ` · ${h.city}` : ""}`;
        return (
          <Card key={`${h.kind}-${h.ownerId ?? i}`} style={{ padding: 12, gap: 12 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingHorizontal: 4, paddingTop: 4 }}>
              {paused ? <IconBadge color={t.mode === "dark" ? "#3A4652" : "#D9DDD8"} /> : <IconBadge />}
              <View style={{ flex: 1 }}>
                <Text v="heading" style={{ fontSize: 22 }}>{h.name}</Text>
                <Text muted>{subtitle}</Text>
              </View>
              {paused ? <Feather name="lock" size={26} color={t.text} accessibilityLabel="Paused" /> :
                h.kind === "mine" ? <Feather name="chevron-right" size={26} color={t.text} onPress={() => router.push("/cameras/privacy")} accessibilityLabel="Household privacy" /> : null}
            </View>
            {!paused && h.cameras.length === 0 && h.kind === "mine" && <Text muted style={{ paddingHorizontal: 4 }}>No cameras yet. Tap “Add camera” below.</Text>}
            {!paused && pairs(h.cameras).map((pair, j) => (
              <View key={j} style={{ flexDirection: "row", gap: 10 }}>
                {pair.map((c) => <CameraThumb key={c.id} id={c.id} name={c.name} status={c.status} privacyMode={c.privacyMode} canView={c.permissions === null || c.permissions.includes("live_view")} />)}
                {pair.length === 1 && <View style={{ flex: 1 }} />}
              </View>
            ))}
          </Card>
        );
      })}
      <Button title="Connect another household" icon="plus-circle" onPress={() => router.push("/cameras/connect")} />
      <Row>
        <View style={{ flex: 1 }}><Button kind="secondary" compact title="Add camera" icon="video" onPress={() => router.push("/cameras/add")} /></View>
        <View style={{ flex: 1 }}><Button kind="secondary" compact title="Privacy" icon="shield" onPress={() => router.push("/cameras/privacy")} /></View>
      </Row>
      <Row>
        <View style={{ flex: 1 }}><Button kind="ghost" compact title="Automations" onPress={() => router.push("/cameras/automations")} /></View>
        <View style={{ flex: 1 }}><Button kind="ghost" compact title="Storage" onPress={() => router.push("/cameras/storage")} /></View>
      </Row>
    </Screen>
  );
}
