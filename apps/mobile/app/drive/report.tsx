import { router } from "expo-router";
import { useState } from "react";
import * as Location from "expo-location";
import * as Haptics from "expo-haptics";
import { ApiError } from "@around-you/api-client";
import { allowFreeText } from "@around-you/navigation-engine";
import type { RoadReportType } from "@around-you/shared-types";
import { Button, Field, Screen, Text } from "@/components/ui";
import { api } from "@/services/api";

const TYPES: Array<[RoadReportType, string]> = [["police", "Police"], ["accident", "Accident"], ["construction", "Construction"], ["congestion", "Heavy traffic"], ["road_closed", "Road closed"], ["object_on_road", "Object on road"], ["flooding", "Flooding"], ["hazard", "Dangerous conditions"], ["disabled_vehicle", "Stalled vehicle"]];

/** Big one-tap targets; notes only when stopped or in passenger mode. */
export default function Report() {
  const [note, setNote] = useState(""); const [passenger, setPassenger] = useState(false); const [msg, setMsg] = useState<string | null>(null);
  const [speed, setSpeed] = useState<number | null>(null);
  const send = async (type: RoadReportType) => {
    const l = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    const s = l.coords.speed != null && l.coords.speed >= 0 ? l.coords.speed : null;
    setSpeed(s);
    try {
      const r = await api.post<{ merged: boolean; status?: string }>(`/api/reports${passenger ? "?passenger=1" : ""}`, { type, location: { lat: l.coords.latitude, lng: l.coords.longitude }, heading: l.coords.heading != null && l.coords.heading >= 0 ? l.coords.heading : null, note: note || undefined, reporterSpeedMps: s });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setMsg(r.merged ? "Thanks — confirmed an existing report." : r.status === "pending_moderation" ? "Thanks — it'll appear after a quick review." : "Thanks — reported.");
      setTimeout(() => router.back(), 1200);
    } catch (e) { setMsg(e instanceof ApiError ? e.message : "Couldn't send report."); }
  };
  return (
    <Screen>
      <Text v="title" role="header">Report</Text>
      <Text muted>Police reports are shown to others as unverified community observations.</Text>
      {TYPES.map(([t, l]) => <Button key={t} kind="secondary" title={l} onPress={() => send(t)} />)}
      {allowFreeText(speed, passenger) && <Field label="Optional note" value={note} onChangeText={setNote} maxLength={140} />}
      <Button kind="ghost" title={passenger ? "Passenger mode: on" : "I'm a passenger"} onPress={() => setPassenger(!passenger)} />
      {msg && <Text role="alert">{msg}</Text>}
    </Screen>
  );
}
