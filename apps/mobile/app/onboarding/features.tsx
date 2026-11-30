import { router } from "expo-router";
import { useState } from "react";
import { Switch, View } from "react-native";
import { Button, Card, Screen, Text } from "@/components/ui";
import { api } from "@/services/api";
import { useSession } from "@/hooks/useSession";

const FEATURES = [
  { key: "people", title: "People", body: "Share location with family or friends. Off until you join a circle and turn it on." },
  { key: "drive", title: "Drive", body: "Navigation and community road reports. Works without sharing your location with anyone." },
  { key: "cameras", title: "Cameras", body: "Connect cameras you already own through a Home Bridge on your network." },
  { key: "safety", title: "Safety", body: "SOS, emergency contacts and check-ins." },
] as const;

export default function Features() {
  const { refresh } = useSession();
  const [on, setOn] = useState({ people: true, drive: true, cameras: false, safety: true });
  return (
    <Screen>
      <Text v="title" role="header">What do you want to use?</Text>
      <Text muted>You can change this any time in Settings. We'll only ask for permissions when a feature needs them.</Text>
      {FEATURES.map((f) => (
        <Card key={f.key}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <View style={{ flex: 1 }}><Text v="heading">{f.title}</Text><Text muted>{f.body}</Text></View>
            <Switch value={on[f.key]} onValueChange={(v) => setOn({ ...on, [f.key]: v })} accessibilityLabel={`Enable ${f.title}`} />
          </View>
        </Card>
      ))}
      <Button title="Continue" onPress={async () => { await api.patch("/api/me", { enabledFeatures: on }); await refresh(); router.replace(on.people || on.drive ? "/onboarding/permissions" : "/(tabs)"); }} />
    </Screen>
  );
}
