import { useState } from "react";
import { Button, Card, Field, Screen, Text } from "@/components/ui";
import { api } from "@/services/api";

const FAQ = [
  ["Why did my location stop updating?", "Background updates stop if you force-quit the app, turn on Low Power/Battery Saver restrictions, or remove “Always” location permission."],
  ["Who can see me?", "Only circles you joined, only when your sharing for that circle is on. Approximate mode shows about 1 km."],
  ["Is police reporting real-time police tracking?", "No — they're unverified community observations that expire."],
  ["Does SOS contact 911?", "No. It alerts your circle and contacts. Use the Call button to reach emergency services."],
  ["Which cameras work?", "Cameras with ONVIF/RTSP through the Home Bridge. Some brands only work in their own app for now — see Add camera."],
] as const;

export default function Help() {
  const [subject, setSubject] = useState(""); const [body, setBody] = useState(""); const [sent, setSent] = useState(false);
  return (
    <Screen>
      <Text v="title" role="header">Help & support</Text>
      {FAQ.map(([q, a]) => <Card key={q}><Text v="heading">{q}</Text><Text muted>{a}</Text></Card>)}
      {sent ? <Text>Thanks — we got your message.</Text> : (<>
        <Field label="Subject" value={subject} onChangeText={setSubject} />
        <Field label="Message" value={body} onChangeText={setBody} multiline numberOfLines={5} style={{ minHeight: 120 }} />
        <Button title="Send to support" disabled={subject.length < 3 || body.length < 10} onPress={async () => { await api.post("/api/support", { subject, body }); setSent(true); }} />
      </>)}
    </Screen>
  );
}
