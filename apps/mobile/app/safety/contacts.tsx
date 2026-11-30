import { useState } from "react";
import { ApiError } from "@around-you/api-client";
import { Button, Card, Field, Screen, Text } from "@/components/ui";
import { useApi } from "@/hooks/useApi";
import { api } from "@/services/api";

type Contact = { id: string; name: string; phone: string; email: string | null; relationship: string | null };

export default function Contacts() {
  const c = useApi<Contact[]>("/api/safety/contacts");
  const [f, setF] = useState({ name: "", phone: "", email: "", relationship: "" });
  const [err, setErr] = useState<string | null>(null);
  return (
    <Screen>
      <Text v="title" role="header">Emergency contacts</Text>
      <Text muted>Contacts with an Around You account get an instant alert. Others get an email if you add one. Contacts without either are shown on the SOS screen for one-tap calling.</Text>
      {(c.data ?? []).map((x) => (
        <Card key={x.id}><Text v="heading">{x.name}</Text><Text muted>{x.phone}{x.email ? ` · ${x.email}` : ""}{x.relationship ? ` · ${x.relationship}` : ""}</Text>
          <Button kind="ghost" title="Remove" onPress={async () => { await api.del(`/api/safety/contacts/${x.id}`); c.reload(); }} /></Card>
      ))}
      <Field label="Name" value={f.name} onChangeText={(v) => setF({ ...f, name: v })} />
      <Field label="Phone" value={f.phone} onChangeText={(v) => setF({ ...f, phone: v })} keyboardType="phone-pad" />
      <Field label="Email (for alerts)" value={f.email} onChangeText={(v) => setF({ ...f, email: v })} keyboardType="email-address" autoCapitalize="none" />
      <Field label="Relationship" value={f.relationship} onChangeText={(v) => setF({ ...f, relationship: v })} />
      {err && <Text role="alert">{err}</Text>}
      <Button title="Add contact" disabled={!f.name || !f.phone} onPress={async () => {
        try { await api.post("/api/safety/contacts", { name: f.name, phone: f.phone, email: f.email || undefined, relationship: f.relationship || undefined }); setF({ name: "", phone: "", email: "", relationship: "" }); c.reload(); }
        catch (e) { setErr(e instanceof ApiError ? e.message : "Couldn't save."); }
      }} />
    </Screen>
  );
}
