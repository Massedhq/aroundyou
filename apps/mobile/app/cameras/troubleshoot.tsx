import { Card, Screen, Text } from "@/components/ui";
import { Unsupported } from "@/components/states";

/** Discovery runs on the Home Bridge (multicast on your LAN), which is more reliable than phones on Wi-Fi. */
export default function Troubleshoot() {
  return (
    <Screen>
      <Text v="title" role="header">Camera discovery & troubleshooting</Text>
      <Unsupported feature="Phone-based discovery" reason="Many phones and Wi-Fi networks block the multicast traffic ONVIF discovery needs. Run discovery on the Home Bridge instead: `npx tsx src/main.ts discover`." />
      {[
        ["Camera not found", "Enable ONVIF/RTSP in the camera's own app. Put the bridge and camera on the same network/VLAN."],
        ["Wrong username or password", "Use the camera's local account (e.g. Tapo 'Camera Account'), not your cloud login."],
        ["Shows offline", "Give the camera a fixed (reserved) IP address in your router so it doesn't change."],
        ["No live view away from home", "The server operator must run the camera gateway. Some strict mobile networks also need a TURN relay."],
        ["Battery cameras", "Most battery cameras sleep and don't offer RTSP. They usually need the manufacturer's app."],
      ].map(([t, b]) => <Card key={t}><Text v="heading">{t}</Text><Text muted>{b}</Text></Card>)}
    </Screen>
  );
}
