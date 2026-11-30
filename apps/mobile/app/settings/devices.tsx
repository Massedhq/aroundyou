import { useState } from "react";
import * as LocalAuthentication from "expo-local-authentication";
import { Badge, Button, Card, Field, Row, Screen, Text } from "@/components/ui";
import { useApi } from "@/hooks/useApi";
import { api } from "@/services/api";
import { useSession } from "@/hooks/useSession";

type Session = { id: string; deviceName: string | null; platform: string | null; createdAt: string; current: boolean };
export default function Devices() {
  const { me, refresh } = useSession();
  const sessions = useApi<Session[]>("/api/auth/sessions");
  const [mfa, setMfa] = useState<{ secret: string; otpauthUri: string } | null>(null); const [code, setCode] = useState(""); const [msg, setMsg] = useState<string | null>(null);
  return (
    <Screen>
      <Text v="title" role="header">Security & devices</Text>
      <Card><Text v="heading">Two-step verification</Text>
        {me?.mfaEnabledAt ? <Badge label="On" tone="good" /> : mfa ? (<>
          <Text muted>Add this key to your authenticator app:</Text><Text selectable v="heading">{mfa.secret}</Text>
          <Field label="6-digit code" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} />
          <Button title="Turn on" onPress={async () => { try { await api.post("/api/auth/mfa/confirm", { code }); setMfa(null); await refresh(); } catch (e) { setMsg((e as Error).message); } }} />
        </>) : <Button kind="secondary" title="Set up" onPress={async () => setMfa(await api.post("/api/auth/mfa/setup"))} />}
        {msg && <Text role="alert">{msg}</Text>}
      </Card>
      <Card><Text v="heading">Biometric unlock</Text><Text muted>Require Face ID / fingerprint when opening the app.</Text>
        <Button kind="secondary" title="Test biometrics" onPress={async () => {
          if (!(await LocalAuthentication.hasHardwareAsync()) || !(await LocalAuthentication.isEnrolledAsync())) { setMsg("No biometrics set up on this phone."); return; }
          const r = await LocalAuthentication.authenticateAsync({ promptMessage: "Unlock Around You" }); setMsg(r.success ? "Biometrics work on this device." : "Not verified.");
        }} /></Card>
      <Text v="heading">Signed-in devices</Text>
      {(sessions.data ?? []).map((s) => (
        <Card key={s.id}><Row><Text v="heading">{s.deviceName ?? s.platform ?? "Device"}</Text>{s.current && <Badge label="This phone" />}</Row><Text muted>Since {new Date(s.createdAt).toLocaleDateString()}</Text>
          {!s.current && <Button kind="ghost" title="Sign out this device" onPress={async () => { await api.del(`/api/auth/sessions/${s.id}`); sessions.reload(); }} />}</Card>
      ))}
    </Screen>
  );
}
