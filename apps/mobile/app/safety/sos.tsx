import { router } from "expo-router";
import { useEffect, useReducer, useRef, useState } from "react";
import { Linking, Pressable, Vibration, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Location from "expo-location";
import { secondsRemaining, sosReducer, emergencyNumberFor, SAFETY_DISCLAIMER, type SosState } from "@around-you/safety-engine";
import { Button, Text } from "@/components/ui";
import { api } from "@/services/api";
import { startTracking } from "@/services/location-task";
import { useSession } from "@/hooks/useSession";

/**
 * Full-screen SOS. 5-second cancellable countdown (30 s for crash detection),
 * strong vibration + large visual countdown for users who can't hear alerts.
 */
export default function SosScreen() {
  const { me } = useSession();
  const [s, dispatch] = useReducer(sosReducer, { phase: "idle" } as SosState);
  const [now, setNow] = useState(Date.now());
  const [result, setResult] = useState<{ sosId: string; notifiedMembers: number; emailedContacts: number; contactsWithoutReach: Array<{ name: string; phone: string }> } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const sent = useRef(false);
  const num = emergencyNumberFor(me?.profile?.countryCode);

  useEffect(() => { dispatch({ type: "trigger", trigger: "manual_button", now: Date.now() }); Vibration.vibrate([0, 400, 200, 400], true); return () => Vibration.cancel(); }, []);
  useEffect(() => { const id = setInterval(() => { const n = Date.now(); setNow(n); dispatch({ type: "tick", now: n }); }, 250); return () => clearInterval(id); }, []);
  useEffect(() => {
    if (s.phase !== "active" || sent.current) return;
    sent.current = true;
    Vibration.cancel();
    (async () => {
      let location: { lat: number; lng: number } | null = null, accuracy: number | null = null;
      try { const l = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }); location = { lat: l.coords.latitude, lng: l.coords.longitude }; accuracy = l.coords.accuracy; } catch { /* send without location */ }
      try {
        setResult(await api.post("/api/safety/sos", { trigger: s.trigger, location, accuracy }));
        startTracking({ sosActive: true }).catch(() => {}); // high-frequency updates only if background permission was granted
      } catch (e) { setErr("Couldn't send the alert. Call emergency services or your contacts directly."); }
    })();
  }, [s.phase]); // eslint-disable-line

  const left = secondsRemaining(s, now);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: s.phase === "active" || result ? "#C62828" : "#101820", padding: 24, justifyContent: "space-between" }}>
      {s.phase === "countdown" && (
        <>
          <View accessibilityLiveRegion="assertive" style={{ alignItems: "center", marginTop: 60, gap: 12 }}>
            <Text v="title" style={{ color: "#F6F7F4" }}>Sending SOS in</Text>
            <Text style={{ color: "#D8F46A", fontSize: 120, fontWeight: "800", lineHeight: 130 }}>{left}</Text>
            <Text style={{ color: "#F6F7F4", textAlign: "center" }}>Your circle and emergency contacts will get your location.</Text>
          </View>
          <View style={{ gap: 12 }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Cancel SOS" onPress={async () => { dispatch({ type: "cancel", now: Date.now() }); Vibration.cancel(); api.post("/api/safety/sos/cancelled", { trigger: "manual_button" }).catch(() => {}); router.back(); }}
              style={{ backgroundColor: "#F6F7F4", borderRadius: 999, minHeight: 72, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: "#101820", fontSize: 22, fontWeight: "800" }}>Cancel</Text>
            </Pressable>
            <Button kind="danger" title="Send now" onPress={() => dispatch({ type: "confirm_now", now: Date.now() })} />
          </View>
        </>
      )}
      {(s.phase === "active" || s.phase === "resolved") && (
        <View style={{ gap: 16, marginTop: 40 }} accessibilityLiveRegion="assertive">
          <Text v="display" style={{ color: "#fff" }}>{err ? "Alert not sent" : result ? "Help is being alerted" : "Sending…"}</Text>
          {err && <Text style={{ color: "#fff" }}>{err}</Text>}
          {result && <Text style={{ color: "#fff" }}>{result.notifiedMembers} people notified in the app · {result.emailedContacts} emailed.</Text>}
          {result?.contactsWithoutReach.map((c) => <Button key={c.phone} kind="secondary" title={`Call ${c.name}`} onPress={() => Linking.openURL(`tel:${c.phone}`)} />)}
          <Pressable accessibilityRole="button" accessibilityLabel={`Call ${num}`} onPress={() => Linking.openURL(`tel:${num}`)} style={{ backgroundColor: "#fff", borderRadius: 999, minHeight: 72, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: "#C62828", fontSize: 22, fontWeight: "800" }}>Call {num}</Text>
          </Pressable>
          <Text style={{ color: "#fff" }}>{SAFETY_DISCLAIMER}</Text>
          {result && s.phase !== "resolved" && <Button kind="secondary" title="I'm safe now" onPress={async () => { await api.post(`/api/safety/sos/${result.sosId}/resolve`).catch(() => {}); dispatch({ type: "resolve", now: Date.now() }); router.back(); }} />}
        </View>
      )}
    </SafeAreaView>
  );
}
