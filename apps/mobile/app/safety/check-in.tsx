import { useState } from "react";
import { Button, Field, Row, Screen, Text } from "@/components/ui";
import { api } from "@/services/api";

/** Scheduled check-in: if not confirmed by the due time + grace, the circle is alerted (not emergency services). */
export default function CheckIn() {
  const [label, setLabel] = useState("Walking home"); const [mins, setMins] = useState(30); const [done, setDone] = useState(false);
  return (
    <Screen>
      <Text v="title" role="header">Safety check-in</Text>
      {done ? <Text>Check-in scheduled. Tap “I'm OK” on the Safety tab when you're safe.</Text> : (
        <>
          <Field label="What are you doing?" value={label} onChangeText={setLabel} />
          <Text v="heading">Check in within</Text>
          <Row>{[15, 30, 60, 120].map((m) => <Button key={m} kind={mins === m ? "primary" : "secondary"} title={m < 60 ? `${m} min` : `${m / 60} h`} onPress={() => setMins(m)} />)}</Row>
          <Text muted>If you don't check in within 10 minutes after that, your circle and linked emergency contacts get an alert.</Text>
          <Button title="Start" onPress={async () => { await api.post("/api/safety/check-ins", { label, dueAt: new Date(Date.now() + mins * 60_000).toISOString(), graceMinutes: 10 }); setDone(true); }} />
        </>
      )}
    </Screen>
  );
}
