import { View } from "react-native";
import { Text } from "./ui";
import type { Pin } from "./Map";
export type { Pin } from "./Map";

/** Browser preview only: MapLibre React Native has no web renderer. Shows a simple placeholder with pins listed. */
export function AroundMap({ pins, height = 300 }: { pins: Pin[]; height?: number; showUser?: boolean; center?: { lat: number; lng: number } }) {
  return (
    <View style={{ height, borderRadius: 22, backgroundColor: "#DDE5D8", alignItems: "center", justifyContent: "center", gap: 6 }}>
      <Text muted>Map (native app)</Text>
      {pins.slice(0, 4).map((p) => <Text key={p.id}>{p.label}</Text>)}
    </View>
  );
}
