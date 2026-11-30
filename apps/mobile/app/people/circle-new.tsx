import { router } from "expo-router";
import { useState } from "react";
import { Button, Field, Row, Screen, Text } from "@/components/ui";
import { api } from "@/services/api";

export default function NewCircle() {
  const [name, setName] = useState(""); const [kind, setKind] = useState<"family" | "friends">("family");
  return (
    <Screen>
      <Text v="title" role="header">Create a circle</Text>
      <Field label="Circle name" value={name} onChangeText={setName} placeholder="Evans family" />
      <Row><Button kind={kind === "family" ? "primary" : "secondary"} title="Family" onPress={() => setKind("family")} /><Button kind={kind === "friends" ? "primary" : "secondary"} title="Friends" onPress={() => setKind("friends")} /></Row>
      <Button title="Create" disabled={!name.trim()} onPress={async () => { const c = await api.post<{ id: string }>("/api/circles", { name, kind }); router.replace({ pathname: "/people/invite", params: { circleId: c.id } }); }} />
    </Screen>
  );
}
