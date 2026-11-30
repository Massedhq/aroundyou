import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import type { SharePermission } from "@around-you/camera-engine";
import { Avatar, Card, CheckLead, CheckRow, LivePill, RadioRow, Screen, SectionTitle, Text, Toggle } from "@/components/ui";
import { CameraThumb } from "@/components/CameraThumb";
import { ErrorState, Loading } from "@/components/states";
import { useApi } from "@/hooks/useApi";
import { api } from "@/services/api";
import { useTheme } from "@/components/theme";

type Person = { userId: string; name: string; avatarUrl: string | null; relation: "circle" | "household"; householdName: string | null; selected: boolean };
type Sharing = { camera: { id: string; name: string; status: string }; mode: "only_me" | "circle" | "selected"; permissions: SharePermission[]; expiresAt: string | null; pausedAll: boolean; people: Person[]; sharedWithCount: number };
type Cam = { id: string; capabilities: string[] };
type Duration = "1h" | "24h" | "7d" | "forever";

const ACCESS: Array<{ key: SharePermission; label: string; cap?: string }> = [
  { key: "live_view", label: "Watch live camera", cap: "live_view" },
  { key: "recordings", label: "Watch previous recordings", cap: "playback" },
  { key: "two_way_audio", label: "Use two-way audio", cap: "two_way_audio" },
  { key: "motion_alerts", label: "Receive motion alerts", cap: "motion_events" },
  { key: "download", label: "Download recordings", cap: "download" },
];

/** Per-camera sharing settings. Changes save automatically. */
export default function CameraSharing() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTheme();
  const s = useApi<Sharing>(`/api/cameras/${id}/sharing`);
  const cams = useApi<Cam[]>("/api/cameras");
  const caps = new Set(cams.data?.find((c) => c.id === id)?.capabilities ?? []);
  const [mode, setMode] = useState<Sharing["mode"]>("only_me");
  const [selected, setSelected] = useState<string[]>([]);
  const [perms, setPerms] = useState<SharePermission[]>(["live_view"]);
  const [duration, setDuration] = useState<Duration>("forever");
  const [paused, setPaused] = useState(false);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const loaded = useRef(false);
  const saved = useRef("");

  useEffect(() => {
    if (!s.data || loaded.current) return;
    loaded.current = true;
    setMode(s.data.mode); setPerms(s.data.permissions); setPaused(s.data.pausedAll);
    const sel = s.data.people.filter((p) => p.selected).map((p) => p.userId);
    setSelected(sel);
    saved.current = JSON.stringify([s.data.mode, s.data.mode === "selected" ? sel : [], s.data.permissions, "forever"]);
  }, [s.data]);

  useEffect(() => {
    if (!loaded.current) return;
    const snapshot = JSON.stringify([mode, mode === "selected" ? selected : [], perms, duration]);
    if (snapshot === saved.current) return;
    setStatus("saving");
    const h = setTimeout(async () => {
      try { await api.put(`/api/cameras/${id}/sharing`, { mode, userIds: mode === "selected" ? selected : [], permissions: perms.length ? perms : ["live_view"], duration }); saved.current = snapshot; setStatus("saved"); }
      catch { setStatus("error"); }
    }, 500);
    return () => clearTimeout(h);
  }, [mode, selected, perms, duration, id]);

  if (s.loading && !s.data) return <Screen headerVariant="dark"><Loading /></Screen>;
  if (s.error || !s.data) return <Screen headerVariant="dark"><ErrorState message={s.error ?? "Couldn't load"} onRetry={s.reload} /></Screen>;
  const d = s.data;
  const count = mode === "only_me" ? 0 : mode === "circle" ? d.people.filter((p) => p.relation === "circle").length : selected.length;
  const toggle = <T,>(xs: T[], x: T) => (xs.includes(x) ? xs.filter((y) => y !== x) : [...xs, x]);

  return (
    <Screen headerVariant="dark">
      <View style={{ flexDirection: "row", gap: 14, alignItems: "center" }}>
        <View style={{ width: 130 }}><CameraThumb id={d.camera.id} name="" status={d.camera.status} /></View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text v="heading" style={{ fontSize: 22 }} role="header">{d.camera.name} — Sharing settings</Text>
          <Text muted>Control who can view and interact with this camera.</Text>
          <LivePill onImage={false} label={d.camera.status === "online" ? "Live" : "Offline"} live={d.camera.status === "online"} />
        </View>
      </View>

      <Card style={{ gap: 2, padding: 10 }}>
        <RadioRow label="Only me" selected={mode === "only_me"} onPress={() => setMode("only_me")} />
        <RadioRow label="Everyone in my family circle" selected={mode === "circle"} onPress={() => setMode("circle")} />
        <RadioRow label="Selected family members" selected={mode === "selected"} onPress={() => setMode("selected")} />
        {mode === "selected" && (
          <View style={{ paddingLeft: 30, paddingRight: 6, borderTopWidth: 1, borderTopColor: t.border, marginTop: 6 }}>
            {d.people.length === 0 && <Text muted style={{ paddingVertical: 10 }}>Invite family to a circle or connect a household to share with them.</Text>}
            {d.people.map((p) => (
              <CheckRow key={p.userId} label={p.name} hint={p.householdName ?? (p.relation === "circle" ? "Family circle" : undefined)} checked={selected.includes(p.userId)}
                onPress={() => setSelected(toggle(selected, p.userId))} left={<Avatar name={p.name} uri={p.avatarUrl} />} />
            ))}
          </View>
        )}
      </Card>

      <SectionTitle title="What can they access?" />
      <Card style={{ gap: 0, paddingVertical: 8 }}>
        {ACCESS.map((a) => {
          const unsupported = a.cap ? !caps.has(a.cap) && cams.data !== null : false;
          return <CheckLead key={a.key} label={a.label} checked={perms.includes(a.key) && !unsupported} disabled={mode === "only_me" || unsupported}
            hint={unsupported ? "This camera doesn't support this" : undefined} onPress={() => setPerms(toggle(perms, a.key))} />;
        })}
      </Card>

      <SectionTitle title="Sharing duration" />
      <Card style={{ gap: 2, padding: 10 }}>
        {([["1h", "One hour"], ["24h", "24 hours"], ["7d", "7 days"], ["forever", "Until I turn it off"]] as const).map(([k, l]) => (
          <RadioRow key={k} label={l} selected={duration === k} onPress={() => setDuration(k)} />
        ))}
      </Card>

      <Card style={{ flexDirection: "row", alignItems: "center" }}>
        <Text v="heading" style={{ flex: 1 }}>Temporarily pause all sharing</Text>
        <Toggle value={paused} label="Temporarily pause all sharing" onValueChange={async (v) => { setPaused(v); await api.put("/api/households/pause", { paused: v }); }} />
      </Card>

      <Card tone="lime" style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
        <View style={{ width: 58, height: 58, borderRadius: 29, backgroundColor: "#DDF19A", alignItems: "center", justifyContent: "center" }}>
          <MaterialCommunityIcons name="account-group" size={34} color="#2E7D32" />
        </View>
        <View style={{ width: 1.5, alignSelf: "stretch", backgroundColor: "#9CCB2E" }} />
        <View style={{ flex: 1 }} accessibilityLiveRegion="polite">
          <Text v="heading" style={{ color: "#101820" }}>
            {paused ? "Sharing is paused for everyone." : count === 0 ? "Only you can see this camera." : `Shared with ${count} ${mode === "circle" ? "circle" : "selected"} ${count === 1 ? "member" : "members"}.`}
          </Text>
          <Text v="caption" style={{ color: "#3D4A2A" }}>{status === "saving" ? "Saving…" : status === "saved" ? "Saved" : status === "error" ? "Couldn't save — check your connection" : " "}</Text>
        </View>
      </Card>
    </Screen>
  );
}
