import { Card, Screen, Text } from "@/components/ui";

/** Storage settings are applied on the bridge (RETENTION_DAYS / RETENTION_MAX_GB). */
export default function Storage() {
  return (
    <Screen>
      <Text v="title" role="header">Recording storage</Text>
      <Card><Text v="heading">Where recordings live</Text><Text muted>On the disk or NAS your Home Bridge writes to — not in our cloud. Nothing is uploaded unless you add optional encrypted cloud backup in the future.</Text></Card>
      <Card><Text v="heading">Retention</Text><Text muted>The bridge keeps 14 days or 200 GB by default, deleting the oldest continuous footage first. Change RETENTION_DAYS and RETENTION_MAX_GB in the bridge's docker-compose.yml. You'll get a notification at 90% full.</Text></Card>
      <Card><Text v="heading">When you still need the maker's plan</Text><Text muted>Cloud-only cameras (some Arlo, Ring, Blink and Nest models) can't stream to your own storage. Their recording still requires the manufacturer's subscription or their own local storage (e.g. a SmartHub or Sync Module with USB/microSD).</Text></Card>
    </Screen>
  );
}
