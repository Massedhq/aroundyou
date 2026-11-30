import { router } from "expo-router";
import { View } from "react-native";
import { MarkOnly } from "@/components/brand";
import { Button, Card, IconTile, ListRow, Row, Screen, SectionTitle, Text } from "@/components/ui";
import { useTheme } from "@/components/theme";
import { useSession } from "@/hooks/useSession";

const NAV = [
  { icon: "home", title: "Home", sub: "Your complete activity dashboard", to: "/(tabs)" },
  { icon: "users", title: "People", sub: "Family, friends and live location sharing", to: "/(tabs)/people" },
  { icon: "navigation", title: "Drive", sub: "Navigation, traffic, police and construction", to: "/(tabs)/drive" },
  { icon: "video", title: "Cameras", sub: "Connect and manage your existing cameras", to: "/(tabs)/cameras" },
  { icon: "shield", title: "Safety", sub: "Emergency alerts and personal protection", to: "/(tabs)/safety" },
] as const;
const MORE = [
  { icon: "lock", title: "Privacy controls", sub: "Location sharing and data export", to: "/settings/privacy" },
  { icon: "home", title: "Household privacy", sub: "Connected homes and camera sharing", to: "/cameras/privacy" },
  { icon: "bell", title: "Notifications", sub: "Choose what reaches you", to: "/settings/notifications" },
  { icon: "smartphone", title: "Security & devices", sub: "Two-step verification and sessions", to: "/settings/devices" },
  { icon: "layout", title: "Home screen layout", sub: "Reorder your dashboard", to: "/settings/dashboard" },
  { icon: "activity", title: "Crash detection", sub: "Experimental", to: "/settings/crash" },
  { icon: "help-circle", title: "Help & support", sub: "Answers and contact", to: "/settings/help" },
] as const;

export default function Settings() {
  const { me, signOut } = useSession();
  const { pref, setPref, scale, setScale } = useTheme();
  return (
    <Screen headerVariant="dark">
      <Card style={{ gap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
          <View style={{ width: 72, height: 72, borderRadius: 18, backgroundColor: "#101820", alignItems: "center", justifyContent: "center" }}><MarkOnly size={50} /></View>
          <View style={{ flex: 1 }}>
            <Text v="title">{me?.profile?.displayName ?? "around you."}</Text>
            <Text muted>{me?.email}{me && !me.emailVerifiedAt ? " · unverified" : ""}</Text>
          </View>
        </View>
      </Card>
      <SectionTitle title="Main navigation" />
      <Card style={{ paddingVertical: 4 }}>
        {NAV.map((n) => <ListRow key={n.title} title={n.title} subtitle={n.sub} left={<IconTile icon={n.icon} />} onPress={() => router.push(n.to as never)} />)}
      </Card>
      <SectionTitle title="Settings" />
      <Card style={{ paddingVertical: 4 }}>
        {MORE.map((n) => <ListRow key={n.title} title={n.title} subtitle={n.sub} left={<IconTile icon={n.icon} size={48} />} onPress={() => router.push(n.to as never)} />)}
      </Card>
      <Card>
        <Text v="heading">Appearance</Text>
        <Row>{(["system", "light", "dark"] as const).map((p) => <Button key={p} compact kind={pref === p ? "primary" : "secondary"} title={p[0]!.toUpperCase() + p.slice(1)} onPress={() => setPref(p)} />)}</Row>
        <Text v="heading">Text size</Text>
        <Row>{[0.9, 1, 1.2, 1.4].map((s) => <Button key={s} compact kind={scale === s ? "primary" : "secondary"} title={`${Math.round(s * 100)}%`} onPress={() => setScale(s)} />)}</Row>
      </Card>
      <Button kind="secondary" icon="log-out" title="Sign out" onPress={async () => { await signOut(); router.replace("/(auth)/welcome"); }} />
      <Button kind="danger" icon="trash-2" title="Delete account" onPress={() => router.push("/settings/delete-account")} />
    </Screen>
  );
}
