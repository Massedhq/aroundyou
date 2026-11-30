import { router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Switch } from "react-native";
import * as Location from "expo-location";
import { CRASH_DETECTION_LABEL } from "@around-you/safety-engine";
import { Badge, Card, Row, Screen, Text } from "@/components/ui";
import { startCrashMonitor } from "@/services/crash-detection";

/** Off by default. Runs only while this screen's toggle is on and the app is running. */
export default function Crash() {
  const [on, setOn] = useState(false);
  const speed = useRef<number | null>(null);
  useEffect(() => {
    if (!on) return;
    let sub: Location.LocationSubscription | null = null;
    Location.watchPositionAsync({ accuracy: Location.Accuracy.High, timeInterval: 1000 }, (l) => { speed.current = l.coords.speed != null && l.coords.speed >= 0 ? l.coords.speed : null; }).then((s) => (sub = s));
    const stop = startCrashMonitor(() => speed.current, () => router.push("/safety/sos"));
    return () => { stop(); sub?.remove(); };
  }, [on]);
  return (
    <Screen>
      <Row><Text v="title" role="header">Potential crash detection</Text><Badge label="Experimental" tone="warn" /></Row>
      <Card><Text>{CRASH_DETECTION_LABEL}</Text><Text muted>When a hard impact at driving speed is followed by a sudden stop and stillness, Around You opens the SOS screen with a 30-second countdown you can cancel. It never calls emergency services by itself. Don't rely on it.</Text></Card>
      <Row><Text style={{ flex: 1 }}>Monitor while driving</Text><Switch value={on} onValueChange={setOn} accessibilityLabel="Enable experimental crash detection" /></Row>
    </Screen>
  );
}
