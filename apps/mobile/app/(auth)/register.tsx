import { router } from "expo-router";
import { useState } from "react";
import { Switch, View } from "react-native";
import { ApiError } from "@around-you/api-client";
import { Button, Field, Screen, Text } from "@/components/ui";
import { api } from "@/services/api";

export default function Register() {
  const [name, setName] = useState(""); const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [age, setAge] = useState(false); const [terms, setTerms] = useState(false);
  const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [done, setDone] = useState(false);
  if (done) return (
    <Screen><Text v="title" role="header">Check your email</Text><Text muted>We sent a link to {email}. Verify, then sign in.</Text>
      <Button title="Go to sign in" onPress={() => router.replace("/(auth)/login")} /></Screen>
  );
  return (
    <Screen>
      <Text v="title" role="header">Create your account</Text>
      <Text muted>Location sharing stays off until you choose to turn it on.</Text>
      <Field label="Your name" value={name} onChangeText={setName} autoComplete="name" />
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" />
      <Field label="Password (10+ characters, a letter and a number)" value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}><Switch value={age} onValueChange={setAge} accessibilityLabel="I am 13 or older" /><Text>I am 13 or older</Text></View>
      <Text muted>Parents: children under 13 need a guardian-managed account (coming soon — see Help).</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}><Switch value={terms} onValueChange={setTerms} accessibilityLabel="I agree to the Terms and Privacy Policy" /><Text>I agree to the Terms and Privacy Policy</Text></View>
      {err && <Text role="alert" style={{ fontWeight: "700" }}>{err}</Text>}
      <Button title="Create account" loading={busy} disabled={!age || !terms || !name || !email || password.length < 10} onPress={async () => {
        setBusy(true); setErr(null);
        try { await api.post("/api/auth/register", { email, password, displayName: name, acceptedTermsVersion: "2026-11-draft", ageAttestation: "13_or_older" }, false); setDone(true); }
        catch (e) { setErr(e instanceof ApiError ? e.message : "Couldn't reach Around You."); } finally { setBusy(false); }
      }} />
    </Screen>
  );
}
