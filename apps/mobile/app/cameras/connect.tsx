import { router } from "expo-router";
import { useState } from "react";
import { Share, View } from "react-native";
import { ApiError } from "@around-you/api-client";
import { MarkOnly } from "@/components/brand";
import { Button, Card, Field, Icon, PageTitle, Screen, Text } from "@/components/ui";
import { api } from "@/services/api";

/** "Connect another household": invite a sibling or trusted family member's home. */
export default function ConnectHousehold() {
  const [mode, setMode] = useState<"invite" | "code">("invite");
  const [name, setName] = useState(""); const [city, setCity] = useState(""); const [contact, setContact] = useState(""); const [code, setCode] = useState("");
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState<{ code: string; emailed: boolean } | null>(null);

  if (sent) return (
    <Screen>
      <View style={{ alignItems: "center" }}><MarkOnly size={110} variant="light" /></View>
      <PageTitle center title="Invitation ready" subtitle={sent.emailed ? `We emailed the invite to ${contact}.` : "Text this code to them — they enter it in Around You."} />
      <Card style={{ alignItems: "center", paddingVertical: 22 }}>
        <Text muted>Household code</Text>
        <Text v="display" style={{ letterSpacing: 6 }} selectable>{sent.code}</Text>
        <Text muted v="caption">Expires in 7 days · works once</Text>
      </Card>
      <Button title="Share code" icon="send" onPress={() => Share.share({ message: `Connect our homes on Around You. Household code: ${sent.code}` })} />
      <Button kind="secondary" title="Done" onPress={() => router.replace("/cameras/privacy")} />
    </Screen>
  );

  return (
    <Screen footer={mode === "invite"
      ? <Button title="Send invitation" icon="send" loading={busy} disabled={!name.trim() || contact.trim().length < 3} onPress={async () => {
          setBusy(true); setErr(null);
          try { setSent(await api.post("/api/households/connections", { name, city: city || undefined, contact })); }
          catch (e) { setErr(e instanceof ApiError ? e.message : "Couldn't send the invitation."); } finally { setBusy(false); }
        }} />
      : <Button title="Connect household" icon="link" loading={busy} disabled={code.trim().length < 6} onPress={async () => {
          setBusy(true); setErr(null);
          try { await api.post("/api/households/accept", { code }); router.replace("/(tabs)/cameras"); }
          catch (e) { setErr(e instanceof ApiError ? e.message : "Couldn't connect."); } finally { setBusy(false); }
        }} />}>
      <View style={{ alignItems: "center", marginTop: -4 }}><MarkOnly size={110} variant="light" /></View>
      <PageTitle center title="Connect another household" subtitle="Securely connect a sibling's or trusted family member's home to Around You. View their shared cameras and look out for each other — without sharing any passwords." />
      {mode === "invite" ? (
        <>
          <Field icon="home" label="Household name" value={name} onChangeText={setName} placeholder="e.g. Sister's Home" />
          <Field icon="map-pin" label="City or location" value={city} onChangeText={setCity} placeholder="e.g. Houston, TX" />
          <Field icon="mail" label="Invite email or phone" value={contact} onChangeText={setContact} placeholder="Enter email address or mobile number" autoCapitalize="none" keyboardType="email-address" />
        </>
      ) : (
        <Field icon="key" label="Household code" value={code} onChangeText={(v) => setCode(v.toUpperCase())} placeholder="8-character code" autoCapitalize="characters" maxLength={12} />
      )}
      <Card style={{ flexDirection: "row", gap: 14, backgroundColor: undefined }}>
        <Icon name="shield" size={30} color="#1D5FBF" />
        <View style={{ flex: 1, gap: 4 }}>
          <Text v="heading">Your cameras stay private</Text>
          <Text muted>Cameras and home devices remain private by default. You choose which cameras, features and access permissions to share at any time.</Text>
        </View>
      </Card>
      {err && <Text role="alert" style={{ color: "#D92D20", fontWeight: "700" }}>{err}</Text>}
      <Button kind="ghost" compact title={mode === "invite" ? "I have a household code" : "Send an invitation instead"} onPress={() => { setMode(mode === "invite" ? "code" : "invite"); setErr(null); }} />
    </Screen>
  );
}
