import { View } from "react-native";
import { Camera, Map, Marker, UserLocation } from "@maplibre/maplibre-react-native";
import { MAP_STYLE_URL } from "@/services/config";
import { Text } from "./ui";

export interface Pin { id: string; lat: number; lng: number; label: string; stale?: boolean; color?: string; onPress?: () => void }

/** MapLibre native map (v11 API). Attribution stays visible (OSM ODbL requirement). */
export function AroundMap({ pins, height = 300, showUser = true, center }: { pins: Pin[]; height?: number; showUser?: boolean; center?: { lat: number; lng: number } }) {
  const first = center ?? pins[0];
  return (
    <View style={{ height, borderRadius: 22, overflow: "hidden" }} accessibilityLabel={`Map with ${pins.length} ${pins.length === 1 ? "marker" : "markers"}`}>
      <Map style={{ flex: 1 }} mapStyle={MAP_STYLE_URL} attribution logo={false}>
        <Camera initialViewState={first ? { center: [first.lng, first.lat], zoom: 13 } : { center: [-96.8, 33.0], zoom: 3 }} />
        {showUser && <UserLocation />}
        {pins.map((p) => (
          <Marker key={p.id} lngLat={[p.lng, p.lat]} anchor="center">
            <View accessibilityLabel={`${p.label}${p.stale ? ", location not live" : ""}`} onTouchEnd={p.onPress}
              style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: p.color ?? "#101820", borderWidth: 3, borderColor: p.stale ? "#87939F" : "#D8F46A", alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: "#D8F46A", fontWeight: "800" }}>{p.label.slice(0, 1).toUpperCase()}</Text>
            </View>
          </Marker>
        ))}
      </Map>
    </View>
  );
}
