import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Share } from "react-native";
import { Button, Card, Row, Screen, Text } from "@/components/ui";
import { api } from "@/services/api";

export default function Invite() {
  const { circleId } = useLocalSearchParams<{ circleId: string }>();
  const [code, setCode] = useState<string | null>(null); const [role, setRole] = useState<"member" | "guardian">("member");
  return (
    <Screen>
      <Text v="title" role="header">Invite members</Text>
      <Text muted>Each code works once and expires in 72 hours. Invited people choose for themselves whether to share their location.</Text>
      <Row><Button kind={role === "member" ? "primary" : "secondary"} title="Member" onPress={() => setRole("member")} /><Button kind={role === "guardian" ? "primary" : "secondary"} title="Guardian" onPress={() => setRole("guardian")} /></Row>
      <Button title="Create invite code" onPress={async () => setCode((await api.post<{ code: string }>(`/api/circles/${circleId}/invites`, { role })).code)} />
      {code && (
        <Card>
          <Text v="display" style={{ letterSpacing: 4, textAlign: "center" }}>{code}</Text>
          <Button kind="secondary" title="Share" onPress={() => Share.share({ message: `Join my circle on Around You with code ${code}` })} />
        </Card>
      )}
    </Screen>
  );
}
