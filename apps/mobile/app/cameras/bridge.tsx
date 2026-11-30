import { useState } from "react";
import * as Clipboard from "expo-clipboard";
import { Button, Card, Field, Screen, Text } from "@/components/ui";
import { api } from "@/services/api";

/** Home Bridge setup: create a 15-minute pairing code, then run the bridge at home. */
export default function BridgeSetup() {
  const [name, setName] = useState("Home Bridge");
  const [code, setCode] = useState<string | null>(null);
  return (
    <Screen>
      <Text v="title" role="header">Set up Home Bridge</Text>
      <Card>
        <Text v="heading">What you need</Text>
        <Text muted>• An always-on computer, mini-PC, Raspberry Pi 4/5 or NAS on the same network as your cameras{"\n"}• Docker (recommended) or Node.js 22{"\n"}• Storage for recordings (an external drive or NAS share){"\n"}Your phone does not need to stay on for recording.</Text>
      </Card>
      {!code ? (
        <>
          <Field label="Bridge name" value={name} onChangeText={setName} />
          <Button title="Create pairing code" onPress={async () => setCode((await api.post<{ pairingCode: string }>("/api/bridges", { name })).pairingCode)} />
        </>
      ) : (
        <Card>
          <Text v="heading">Pairing code (valid 15 minutes)</Text>
          <Text v="display" style={{ letterSpacing: 4 }}>{code}</Text>
          <Button kind="secondary" title="Copy code" onPress={() => Clipboard.setStringAsync(code)} />
          <Text muted>On the bridge computer, run:{"\n"}docker compose -f services/home-bridge/docker-compose.yml run --rm bridge npx tsx src/main.ts pair{"\n"}then enter this code. Full guide: HOME_BRIDGE_SETUP.md.</Text>
        </Card>
      )}
    </Screen>
  );
}
