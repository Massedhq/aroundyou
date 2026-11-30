import { router } from "expo-router";
import { useState } from "react";
import * as Location from "expo-location";
import { Button, Card, Screen, Text } from "@/components/ui";
import { registerForPush } from "@/services/push";

/** Explains each permission BEFORE the system prompt. Nothing is requested without a tap. */
export default function Permissions() {
  const [loc, setLoc] = useState<string | null>(null);
  const [push, setPush] = useState<string | null>(null);
  return (
    <Screen>
      <Text v="title" role="header">A couple of permissions</Text>
      <Card>
        <Text v="heading">Location while using the app</Text>
        <Text muted>Shows you on the map and powers navigation. "Always" location is only requested later, if you choose to share with a circle.</Text>
        <Button kind="secondary" title={loc ? `Location: ${loc}` : "Allow location"} disabled={!!loc} onPress={async () => setLoc((await Location.requestForegroundPermissionsAsync()).status)} />
      </Card>
      <Card>
        <Text v="heading">Notifications</Text>
        <Text muted>Arrivals, doorbell rings and SOS alerts from your circle. Emergency alerts are always delivered; everything else you can tune.</Text>
        <Button kind="secondary" title={push ? `Notifications: ${push}` : "Allow notifications"} disabled={!!push} onPress={async () => setPush(await registerForPush())} />
      </Card>
      <Button title="Done" onPress={() => router.replace("/(tabs)")} />
      <Text muted>You can skip both — the app still works, with fewer features.</Text>
    </Screen>
  );
}
