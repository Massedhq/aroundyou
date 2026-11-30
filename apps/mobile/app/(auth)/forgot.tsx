import { useState } from "react";
import { Button, Field, Screen, Text } from "@/components/ui";
import { api } from "@/services/api";

export default function Forgot() {
  const [email, setEmail] = useState(""); const [sent, setSent] = useState(false); const [busy, setBusy] = useState(false);
  return (
    <Screen>
      <Text v="title" role="header">Account recovery</Text>
      {sent ? <Text>If that email has an account, a reset link is on its way. Open it on this phone or any browser.</Text> : (
        <>
          <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" />
          <Button title="Send reset link" loading={busy} disabled={!email} onPress={async () => { setBusy(true); await api.post("/api/auth/forgot-password", { email }, false).catch(() => {}); setSent(true); setBusy(false); }} />
        </>
      )}
    </Screen>
  );
}
