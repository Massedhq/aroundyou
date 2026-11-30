import { useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Share, Switch, View } from "react-native";
import * as Location from "expo-location";
import * as Speech from "expo-speech";
import { useKeepAwake } from "expo-keep-awake";
import { ApiError } from "@around-you/api-client";
import { estimateRemainingSeconds, trackProgress, type RouteOption } from "@around-you/navigation-engine";
import { mpsToMph } from "@around-you/location-engine";
import { Badge, Button, Card, Row, Screen, Text } from "@/components/ui";
import { ErrorState, Loading } from "@/components/states";
import { api } from "@/services/api";

const mi = (m: number) => (m < 160 ? `${Math.round(m * 3.281)} ft` : `${(m / 1609.34).toFixed(1)} mi`);
const mins = (s: number) => (s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`);

/** Route selection + active turn-by-turn navigation. */
export default function RouteScreen() {
  useKeepAwake();
  const p = useLocalSearchParams<{ lat: string; lng: string; name: string }>();
  const dest = { lat: Number(p.lat), lng: Number(p.lng) };
  const [opts, setOpts] = useState({ avoidTolls: false, avoidHighways: false });
  const [routes, setRoutes] = useState<RouteOption[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [chosen, setChosen] = useState<RouteOption | null>(null);
  const [nav, setNav] = useState<{ remainingM: number; etaS: number; nextIdx: number; toNextM: number; speed: number | null } | null>(null);
  const [voice, setVoice] = useState(true);
  const spoken = useRef(new Set<string>());
  const idx = useRef(0);
  const rerouting = useRef(false);

  const fetchRoutes = async (from?: { lat: number; lng: number }) => {
    setErr(null);
    try {
      const origin = from ?? await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }).then((l) => ({ lat: l.coords.latitude, lng: l.coords.longitude }));
      const r = await api.post<{ routes: RouteOption[] }>("/api/routes", { origin, destination: dest, ...opts, alternates: 2 });
      setRoutes(r.routes);
      return r.routes;
    } catch (e) { setErr(e instanceof ApiError ? e.message : "Couldn't get a route."); return null; }
  };
  useEffect(() => { fetchRoutes(); }, [opts.avoidTolls, opts.avoidHighways]); // eslint-disable-line

  useEffect(() => {
    if (!chosen) return;
    let sub: Location.LocationSubscription | null = null;
    idx.current = 0; spoken.current.clear();
    Location.watchPositionAsync({ accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 3 }, async (l) => {
      const pos = { lat: l.coords.latitude, lng: l.coords.longitude };
      const pr = trackProgress(chosen, pos, l.coords.accuracy ?? 20, idx.current);
      idx.current = pr.nearestShapeIndex;
      setNav({ remainingM: pr.remainingM, etaS: estimateRemainingSeconds(chosen, pr.remainingM), nextIdx: pr.nextManeuverIndex, toNextM: pr.distanceToNextManeuverM, speed: l.coords.speed != null && l.coords.speed >= 0 ? l.coords.speed : null });
      const m = chosen.maneuvers[pr.nextManeuverIndex];
      if (voice && m) {
        for (const [th, tag] of [[400, "far"], [80, "near"]] as const) {
          const key = `${pr.nextManeuverIndex}:${tag}`;
          if (pr.distanceToNextManeuverM < th && !spoken.current.has(key)) { spoken.current.add(key); Speech.speak(tag === "far" ? `In ${mi(pr.distanceToNextManeuverM)}, ${m.instruction}` : m.instruction); }
        }
      }
      if (pr.remainingM < 30) { Speech.speak("You have arrived."); sub?.remove(); }
      if (pr.isOffRoute && !rerouting.current) {
        rerouting.current = true;
        if (voice) Speech.speak("Recalculating.");
        const r = await fetchRoutes(pos);
        if (r?.[0]) setChosen(r[0]);
        rerouting.current = false;
      }
    }).then((s) => (sub = s));
    return () => { sub?.remove(); Speech.stop(); };
  }, [chosen]); // eslint-disable-line

  if (err) return <Screen><ErrorState message={err} onRetry={() => fetchRoutes()} /></Screen>;
  if (!routes) return <Screen><Loading label="Finding routes" /></Screen>;

  if (chosen && nav) {
    const m = chosen.maneuvers[nav.nextIdx];
    return (
      <Screen>
        <Card style={{ paddingVertical: 24 }}>
          <Text v="display" role="header">{mi(nav.toNextM)}</Text>
          <Text v="title">{m?.instruction ?? "Continue"}</Text>
        </Card>
        <Row><Badge label={`${mins(nav.etaS)} · ${mi(nav.remainingM)}`} /><Badge label={`Arrive ${new Date(Date.now() + nav.etaS * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`} />
          {nav.speed != null && <Badge label={`${Math.round(mpsToMph(nav.speed))} mph`} />}</Row>
        <Text muted>Speed-limit data isn't shown unless available for this road. ETA uses typical speeds.</Text>
        <Row><Text>Voice</Text><Switch value={voice} onValueChange={setVoice} accessibilityLabel="Voice guidance" /></Row>
        <Button kind="secondary" title="Share ETA" onPress={() => Share.share({ message: `Heading to ${p.name}. ETA ${new Date(Date.now() + nav.etaS * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}.` })} />
        <Button kind="danger" title="End navigation" onPress={() => { setChosen(null); setNav(null); Speech.stop(); }} />
      </Screen>
    );
  }
  return (
    <Screen>
      <Text v="title" role="header">To {p.name}</Text>
      <Row><Text>Avoid tolls</Text><Switch value={opts.avoidTolls} onValueChange={(v) => setOpts({ ...opts, avoidTolls: v })} /><Text>Avoid highways</Text><Switch value={opts.avoidHighways} onValueChange={(v) => setOpts({ ...opts, avoidHighways: v })} /></Row>
      {routes.map((r) => (
        <Card key={r.id}>
          <Row><Text v="heading">{mins(r.durationS)}</Text><Text muted>{mi(r.distanceM)}</Text>{r.hasToll && <Badge label="Tolls" tone="warn" />}</Row>
          <Text muted>{r.summaryLabel}</Text>
          <View style={{ gap: 8 }}><Button title="Go" onPress={() => { setChosen(r); setNav({ remainingM: r.distanceM, etaS: r.durationS, nextIdx: 0, toNextM: r.maneuvers[0]?.distanceM ?? 0, speed: null }); }} /></View>
        </Card>
      ))}
    </Screen>
  );
}
