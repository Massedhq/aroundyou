import { router } from "expo-router";
import { Button, Card, Row, Screen, Text } from "@/components/ui";
import { useTheme } from "@/components/theme";
import { useSession } from "@/hooks/useSession";

export default function Settings() {
  const { me, signOut } = useSession();
  const { pref, setPref, scale, setScale } = useTheme();
  const go = (p: string) => () => router.push(p as never);
  return (
    <Screen>
      <Text v="title" role="header">Settings</Text>
      <Card><Text v="heading">{me?.profile?.displayName}</Text><Text muted>{me?.email}{me && !me.emailVerifiedAt ? " · unverified" : ""}</Text></Card>
      <Card><Text v="heading">Appearance</Text>
        <Row>{(["system", "light", "dark"] as const).map((p) => <Button key={p} kind={pref === p ? "primary" : "secondary"} title={p[0]!.toUpperCase() + p.slice(1)} onPress={() => setPref(p)} />)}</Row>
        <Text v="heading">Text size</Text>
        <Row>{[0.9, 1, 1.2, 1.4].map((s) => <Button key={s} kind={scale === s ? "primary" : "secondary"} title={`${Math.round(s * 100)}%`} onPress={() => setScale(s)} />)}</Row>
      </Card>
      <Button kind="secondary" title="Privacy controls" onPress={go("/settings/privacy")} />
      <Button kind="secondary" title="Notifications" onPress={go("/settings/notifications")} />
      <Button kind="secondary" title="Security & devices" onPress={go("/settings/devices")} />
      <Button kind="secondary" title="Home screen layout" onPress={go("/settings/dashboard")} />
      <Button kind="secondary" title="Crash detection (experimental)" onPress={go("/settings/crash")} />
      <Button kind="secondary" title="Help & support" onPress={go("/settings/help")} />
      <Button kind="ghost" title="Sign out" onPress={async () => { await signOut(); router.replace("/(auth)/welcome"); }} />
      <Button kind="danger" title="Delete account" onPress={go("/settings/delete-account")} />
    </Screen>
  );
}
