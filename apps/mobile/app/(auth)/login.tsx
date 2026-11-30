import { router } from "expo-router";
import { useState } from "react";
import { Platform } from "react-native";
import * as Device from "expo-device";
import { ApiError } from "@around-you/api-client";
import { Button, Field, Screen, Text } from "@/components/ui";
import { api } from "@/services/api";
import { useSession } from "@/hooks/useSession";

export default function Login() {
  const { signIn } = useSession();
  const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [code, setCode] = useState("");
  const [needMfa, setNeedMfa] = useState(false); const [err, setErr] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await api.post<{ accessToken: string; refreshToken: string; deviceId: string }>("/api/auth/login",
        { email, password, mfaCode: needMfa ? code : undefined, platform: Platform.OS === "ios" ? "ios" : "android", deviceName: Device.deviceName ?? Device.modelName ?? "Phone" }, false);
      await signIn(r);
      router.replace("/");
    } catch (e) {
      if (e instanceof ApiError && e.code === "mfa_required") setNeedMfa(true);
      setErr(e instanceof ApiError ? e.message : "Couldn't reach Around You. Check your connection.");
    } finally { setBusy(false); }
  };
  return (
    <Screen>
      <Text v="title" role="header">Sign in</Text>
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" textContentType="username" />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" textContentType="password" />
      {needMfa && <Field label="6-digit code" value={code} onChangeText={setCode} keyboardType="number-pad" maxLength={6} autoComplete="one-time-code" textContentType="oneTimeCode" />}
      {err && <Text role="alert" style={{ fontWeight: "700" }}>{err}</Text>}
      <Button title="Sign in" onPress={submit} loading={busy} disabled={!email || !password} />
      <Button title="Forgot password?" kind="ghost" onPress={() => router.push("/(auth)/forgot")} />
    </Screen>
  );
}
