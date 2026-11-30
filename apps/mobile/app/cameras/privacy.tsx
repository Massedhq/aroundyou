import { router } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Badge, Button, Card, IconBadge, PageTitle, Screen, SectionTitle, StatusBanner, Text, Toggle } from "@/components/ui";
import { useTheme } from "@/components/theme";
import { ErrorState, Loading } from "@/components/states";
import { useApi } from "@/hooks/useApi";
import { api } from "@/services/api";

type Household = { id: string; name: string; city: string | null; status: "pending" | "active"; sharedCameraCount: number; sharing: "active" | "paused" | "nothing_shared" | "invite_pending" };
type Overview = { paused: boolean; activelySharedWith: number; households: Household[] };
const COLORS = ["#9B6BDE", "#3B8BEB", "#E08A2E", "#D9488B", "#2E9E3E"];

/** "Household privacy": pause all sharing, see connected households, revoke access. */
export default function HouseholdPrivacy() {
  const o = useApi<Overview>("/api/households/privacy");
  const [busy, setBusy] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { t } = useTheme();
  if (o.loading && !o.data) return <Screen><Loading /></Screen>;
  if (o.error || !o.data) return <Screen><ErrorState message={o.error ?? "Couldn't load"} onRetry={o.reload} /></Screen>;
  const d = o.data;
  const setPaused = async (paused: boolean) => { setBusy(true); try { await api.put("/api/households/pause", { paused }); await o.reload(); } finally { setBusy(false); } };
  const revoke = (h: Household) => Alert.alert(`Revoke ${h.name}?`, "This household immediately loses access to every camera you've shared with them, and the connection ends. You can invite them again later.", [
    { text: "Cancel", style: "cancel" },
    { text: "Revoke access", style: "destructive", onPress: async () => { await api.post(`/api/households/connections/${h.id}/revoke`); o.reload(); } },
  ]);
  const pill = (h: Household) => h.sharing === "active" ? <Badge tone="good" label="Sharing active" /> : h.sharing === "paused" ? <Badge tone="warn" icon="pause-circle" label="Paused" />
    : h.sharing === "invite_pending" ? <Badge icon="clock" label="Invite sent" /> : <Badge label="Nothing shared" />;

  return (
    <Screen>
      <PageTitle graphic={<MaterialCommunityIcons name="shield-lock" size={78} color="#2E9E3E" />} title="Household privacy" subtitle="Control how your household cameras are shared with other connected homes." />
      <Card style={{ gap: 10 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Feather name="video-off" size={26} color={t.text} />
          <Text v="heading" style={{ flex: 1, fontSize: 17 }}>Pause all shared camera access</Text>
          <Toggle value={d.paused} onValueChange={(v) => !busy && setPaused(v)} label="Pause all shared camera access" />
        </View>
        <Text muted>Active shared viewing sessions are revoked for all connected households while this is on. Your access to your own cameras stays available.</Text>
      </Card>
      {d.paused ? <StatusBanner tone="warn" mci="shield-off" title="Sharing paused" body="No connected household can view your cameras right now." />
        : d.activelySharedWith > 0 ? <StatusBanner title="Sharing active" body={`Your selected cameras are currently shared with ${d.activelySharedWith} connected ${d.activelySharedWith === 1 ? "household" : "households"}.`} />
        : <StatusBanner tone="neutral" mci="shield-outline" title="Nothing shared" body="Your cameras are private. Choose cameras to share from each camera's settings." />}
      <SectionTitle icon="users" title={`Connected households (${d.households.length})`} action={<Button kind="outline" compact icon="plus" title="Add home" onPress={() => router.push("/cameras/connect")} />} />
      {d.households.length > 1 && <Text muted v="caption">Tap a household to select it.</Text>}
      {d.households.length === 0 && <Text muted>No connected households yet.</Text>}
      {d.households.map((h, i) => {
        const selected = (selectedId ?? d.households[0]?.id) === h.id;
        return (
          <Pressable key={h.id} accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={`${h.name}, ${h.sharing.replace("_", " ")}`} onPress={() => setSelectedId(h.id)}>
            <Card style={{ flexDirection: "row", alignItems: "center", gap: 14, borderWidth: selected && d.households.length > 1 ? 2 : 1, borderColor: selected && d.households.length > 1 ? "#C6EC3C" : t.border }}>
              <IconBadge color={COLORS[i % COLORS.length]} size={54} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text v="heading" style={{ fontSize: 20 }}>{h.name}</Text>
                <Text muted>{[h.city, h.status === "pending" ? "Waiting for them to accept" : `${h.sharedCameraCount} shared ${h.sharedCameraCount === 1 ? "camera" : "cameras"}`].filter(Boolean).join(" · ")}</Text>
                <View style={{ marginTop: 6, alignSelf: "flex-start" }}>{pill(h)}</View>
              </View>
              <Feather name="chevron-right" size={22} color={t.text} />
            </Card>
          </Pressable>
        );
      })}
      {d.households.length > 0 && (() => {
        const sel = d.households.find((h) => h.id === (selectedId ?? d.households[0]!.id)) ?? d.households[0]!;
        return (
          <View style={{ gap: 8, marginTop: 6 }}>
            <Button kind="danger" icon="trash-2" title="Revoke access" onPress={() => revoke(sel)} />
            <Text muted center>{`Remove ${sel.name}'s access to your shared cameras immediately.`}</Text>
          </View>
        );
      })()}
    </Screen>
  );
}
