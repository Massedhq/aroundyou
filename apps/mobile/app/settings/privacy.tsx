import { router } from "expo-router";
import { Share } from "react-native";
import { Button, Card, Screen, Text } from "@/components/ui";
import { useApi } from "@/hooks/useApi";
import { api } from "@/services/api";
import { stopTracking } from "@/services/location-task";

type Circle = { id: string; name: string };
export default function Privacy() {
  const circles = useApi<Circle[]>("/api/circles");
  return (
    <Screen>
      <Text v="title" role="header">Privacy controls</Text>
      <Card><Text v="heading">Location sharing per circle</Text>
        {(circles.data ?? []).map((c) => <Button key={c.id} kind="secondary" title={c.name} onPress={() => router.push({ pathname: "/people/sharing", params: { circleId: c.id } })} />)}
      </Card>
      <Button kind="danger" title="Pause sharing everywhere" onPress={async () => {
        for (const c of circles.data ?? []) await api.put("/api/sharing", { circleId: c.id, precision: "paused", shareSpeed: false, shareBattery: false, expiresAt: null });
        await stopTracking(); alert("Sharing paused in all circles.");
      }} />
      <Card><Text v="heading">What we never do</Text><Text muted>• Let anyone turn on your sharing but you{"\n"}• Track you secretly or hide that sharing is on{"\n"}• Give our staff access to your camera feeds or precise location history{"\n"}• Sell your location</Text></Card>
      <Button kind="secondary" title="Export my data" onPress={async () => { const d = await api.get("/api/me/export"); await Share.share({ message: JSON.stringify(d).slice(0, 100_000), title: "Around You data export" }); }} />
    </Screen>
  );
}
