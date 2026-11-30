import { router } from "expo-router";
import { useState } from "react";
import { ApiError } from "@around-you/api-client";
import { Button, Field, Screen, Text } from "@/components/ui";
import { api } from "@/services/api";

export default function Join() {
  const [code, setCode] = useState(""); const [err, setErr] = useState<string | null>(null);
  return (
    <Screen>
      <Text v="title" role="header">Join a circle</Text>
      <Text muted>Joining doesn't share your location. You'll choose that next.</Text>
      <Field label="Invite code" value={code} onChangeText={(v) => setCode(v.toUpperCase())} autoCapitalize="characters" maxLength={12} />
      {err && <Text role="alert">{err}</Text>}
      <Button title="Join" disabled={code.length < 6} onPress={async () => {
        try { const r = await api.post<{ circleId: string }>("/api/invites/accept", { code }); router.replace({ pathname: "/people/sharing", params: { circleId: r.circleId } }); }
        catch (e) { setErr(e instanceof ApiError ? e.message : "Couldn't join."); }
      }} />
    </Screen>
  );
}
