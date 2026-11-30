import { router } from "expo-router";
import { Linking } from "react-native";
import { emergencyNumberFor, SAFETY_DISCLAIMER, CRASH_DETECTION_LABEL } from "@around-you/safety-engine";
import { Badge, Button, Card, Row, Screen, Text, PageTitle } from "@/components/ui";
import { useApi } from "@/hooks/useApi";
import { useSession } from "@/hooks/useSession";

type Contact = { id: string; name: string; phone: string; linkedUserId: string | null };
type Sos = { id: string; trigger: string; state: string; createdAt: string };
type CheckIn = { id: string; label: string | null; dueAt: string; completedAt: string | null };

export default function Safety() {
  const { me } = useSession();
  const num = emergencyNumberFor(me?.profile?.countryCode);
  const contacts = useApi<Contact[]>("/api/safety/contacts");
  const history = useApi<Sos[]>("/api/safety/sos");
  const checkIns = useApi<CheckIn[]>("/api/safety/check-ins");
  const pending = (checkIns.data ?? []).filter((c) => !c.completedAt && Date.parse(c.dueAt) > Date.now() - 3600_000);
  return (
    <Screen header="brand">
      <PageTitle icon="shield" title="Safety" subtitle="Emergency alerts and personal protection." />
      <Button kind="dangerSolid" title="SOS" icon="alert-octagon" a11yHint="Starts a 5-second countdown, then alerts your circle and emergency contacts" onPress={() => router.push("/safety/sos")} />
      <Button kind="secondary" icon="phone" title={`Call ${num}`} a11yHint="Opens your phone dialer with the emergency number" onPress={() => Linking.openURL(`tel:${num}`)} />
      <Text muted>{SAFETY_DISCLAIMER}</Text>
      <Card onPress={() => router.push("/safety/contacts")} label="Emergency contacts">
        <Row><Text v="heading">Emergency contacts</Text><Badge label={String(contacts.data?.length ?? 0)} /></Row>
        {(contacts.data ?? []).length === 0 ? <Text muted>Add at least one person. SOS alerts reach them by app notification or email.</Text> :
          (contacts.data ?? []).map((c) => <Text key={c.id}>{c.name} · {c.phone}</Text>)}
      </Card>
      <Card onPress={() => router.push("/safety/check-in")} label="Safety check-ins">
        <Text v="heading">Check-ins & trip monitoring</Text>
        {pending.length ? pending.map((c) => <Row key={c.id}><Text>{c.label ?? "Check-in"} · due {new Date(c.dueAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</Text>
          <Button kind="primary" title="I'm OK" onPress={async () => { const { api } = await import("@/services/api"); await api.post(`/api/safety/check-ins/${c.id}/complete`); checkIns.reload(); }} /></Row>) :
          <Text muted>If you don't check in on time, your circle is alerted.</Text>}
      </Card>
      <Card onPress={() => router.push("/settings/crash")} label="Crash detection settings">
        <Row><Text v="heading">Potential crash detection</Text><Badge label="Experimental" tone="warn" /></Row>
        <Text muted>{CRASH_DETECTION_LABEL}</Text>
      </Card>
      <Card>
        <Text v="heading">Roadside help</Text>
        <Text muted>Around You doesn't dispatch roadside services. Share your location with your circle and call your insurer or auto club.</Text>
        <Button kind="secondary" title="Share my location with my circle" onPress={() => router.push("/(tabs)/people")} />
      </Card>
      <Card>
        <Text v="heading">Emergency history</Text>
        {(history.data ?? []).length === 0 ? <Text muted>No alerts.</Text> : (history.data ?? []).slice(0, 10).map((h) => <Text key={h.id}>{new Date(h.createdAt).toLocaleString()} · {h.trigger.replace("_", " ")} · {h.state}</Text>)}
      </Card>
    </Screen>
  );
}
