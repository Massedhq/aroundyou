import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Image, Pressable, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { api } from "@/services/api";
import { LivePill, Text } from "./ui";
import { useTheme } from "./theme";

/**
 * Camera tile with a real still frame. The frame is grabbed on demand by the
 * user's Home Bridge and relayed through the camera gateway — never stored in
 * the cloud. Falls back to a neutral tile when no frame is available.
 */
export function CameraThumb({ id, name, status, privacyMode, canView = true }: { id: string; name: string; status: string; privacyMode?: boolean; canView?: boolean }) {
  const { t } = useTheme();
  const [src, setSrc] = useState<{ uri: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const online = status === "online" && !privacyMode;
  useEffect(() => {
    let cancelled = false;
    if (!online || !canView) return;
    (async () => {
      const r = await api.post<{ ticket: string; gatewayUrl: string | null }>(`/api/cameras/${id}/live`);
      if (!r.gatewayUrl) throw new Error("no gateway");
      // Fetch with the short-lived ticket, then show as a data URI (Image can't send auth headers on every platform).
      const res = await fetch(`${r.gatewayUrl}/snapshot?camera=${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${r.ticket}` }, cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const blob = await res.blob();
      const uri = await new Promise<string>((resolve, reject) => { const fr = new FileReader(); fr.onload = () => resolve(String(fr.result)); fr.onerror = reject; fr.readAsDataURL(blob); });
      if (!cancelled) setSrc({ uri });
    })().catch(() => !cancelled && setFailed(true));
    return () => { cancelled = true; };
  }, [id, online, canView]);

  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${name}, ${privacyMode ? "privacy mode" : online ? "live" : "offline"}`} onPress={() => router.push(`/cameras/${id}`)}
      style={{ flex: 1, backgroundColor: t.surface, borderRadius: 16, overflow: "hidden" }}>
      <View style={{ aspectRatio: 16 / 9, backgroundColor: "#1B2833", alignItems: "center", justifyContent: "center", borderRadius: 14, overflow: "hidden" }}>
        {src && !failed ? <Image source={src} style={{ position: "absolute", width: "100%", height: "100%" }} resizeMode="cover" onError={() => setFailed(true)} accessibilityIgnoresInvertColors /> : (
          <Feather name={privacyMode ? "eye-off" : online ? "video" : "video-off"} size={30} color="#87939F" />
        )}
        <View style={{ position: "absolute", top: 8, right: 8 }}>
          {privacyMode ? <LivePill label="Private" live={false} /> : <LivePill label={online ? "Live" : "Offline"} live={online} />}
        </View>
      </View>
      {name ? <Text v="heading" style={{ fontSize: 17, paddingHorizontal: 8, paddingVertical: 10 }}>{name}</Text> : null}
    </Pressable>
  );
}
