import { useState } from "react";
import { Button, Card, Field, Screen, Text } from "@/components/ui";
import { useApi } from "@/hooks/useApi";
import { api } from "@/services/api";

export default function Properties() {
  const p = useApi<Array<{ id: string; name: string; address: string | null }>>("/api/properties");
  const [name, setName] = useState(""); const [address, setAddress] = useState("");
  return (
    <Screen>
      <Text v="title" role="header">Properties</Text>
      {(p.data ?? []).map((x) => <Card key={x.id}><Text v="heading">{x.name}</Text>{x.address ? <Text muted>{x.address}</Text> : null}</Card>)}
      <Field label="Name" value={name} onChangeText={setName} placeholder="Lake house" />
      <Field label="Address (optional)" value={address} onChangeText={setAddress} />
      <Button title="Add property" disabled={!name} onPress={async () => { await api.post("/api/properties", { name, address: address || undefined }); setName(""); setAddress(""); p.reload(); }} />
    </Screen>
  );
}
