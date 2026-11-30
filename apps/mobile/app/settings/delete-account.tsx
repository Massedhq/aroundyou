import { router } from "expo-router";
import { useState } from "react";
import { ApiError } from "@around-you/api-client";
import { Button, Card, Field, Screen, Text } from "@/components/ui";
import { api } from "@/services/api";
import { useSession } from "@/hooks/useSession";

export default function DeleteAccount() {
  const { signOut } = useSession();
  const [pw, setPw] = useState(""); const [err, setErr] = useState<string | null>(null);
  return (
    <Screen>
      <Text v="title" role="header">Delete account</Text>
      <Card><Text>Location sharing stops immediately and you're signed out everywhere. After 14 days, your account, circles you own (transferred if others remain), location history, contacts and settings are permanently erased. Recordings on your own Home Bridge are not touched.</Text></Card>
      <Field label="Confirm with your password" value={pw} onChangeText={setPw} secureTextEntry />
      {err && <Text role="alert">{err}</Text>}
      <Button kind="danger" title="Delete my account" disabled={!pw} onPress={async () => {
        try { await api.post("/api/me/delete", { password: pw }); await signOut(); router.replace("/(auth)/welcome"); }
        catch (e) { setErr(e instanceof ApiError ? e.message : "Couldn't delete account."); }
      }} />
    </Screen>
  );
}
