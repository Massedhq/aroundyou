import { router } from "expo-router";
import { useMemo, useState } from "react";
import { BRANDS, searchBrands, statusLabel } from "@around-you/camera-engine";
import { Badge, Button, Card, Field, Row, Screen, Text } from "@/components/ui";

/** Brand selection + compatibility search. Honest about what each brand allows. */
export default function AddCamera() {
  const [q, setQ] = useState("");
  const list = useMemo(() => (q ? searchBrands(q) : BRANDS), [q]);
  return (
    <Screen>
      <Text v="title" role="header">Add a camera</Text>
      <Field label="Search your camera brand" value={q} onChangeText={setQ} placeholder="e.g. Reolink, Arlo, Tapo" />
      {list.map((b) => (
        <Card key={b.id}>
          <Row><Text v="heading">{b.name}</Text><Badge label={statusLabel(b.status)} tone={b.status === "via_standard" ? "good" : b.status === "pending_partnership" ? "neutral" : "warn"} /></Row>
          <Text muted>{b.notes}</Text>
          {b.status === "via_standard" && <Button title="Connect via Home Bridge" onPress={() => router.push({ pathname: "/cameras/manual", params: { brand: b.id } })} />}
          {b.status === "implemented_untested" && b.id === "nest" && <Text muted>Google Nest connection requires the server operator to register a Google Device Access project. Not enabled on this server yet.</Text>}
          {b.status === "pending_partnership" && <Text muted>We won't ask for your {b.name} password or use unofficial access. Keep using the {b.name} app for these cameras for now.</Text>}
        </Card>
      ))}
      <Button kind="ghost" title="Find cameras on my network" onPress={() => router.push("/cameras/troubleshoot")} />
    </Screen>
  );
}
