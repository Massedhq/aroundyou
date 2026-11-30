import { ActivityIndicator, Linking, View } from "react-native";
import { Button, Card, Text } from "./ui";
import { useTheme } from "./theme";

export function Loading({ label = "Loading" }: { label?: string }) {
  const { t } = useTheme();
  return <View accessibilityLabel={label} accessibilityRole="progressbar" style={{ padding: 32, alignItems: "center" }}><ActivityIndicator color={t.text} /></View>;
}
export function Empty({ title, body, action }: { title: string; body?: string; action?: { label: string; onPress: () => void } }) {
  return <Card><Text v="heading">{title}</Text>{body ? <Text muted>{body}</Text> : null}{action ? <Button title={action.label} onPress={action.onPress} /> : null}</Card>;
}
export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return <Card><Text v="heading" role="alert">Something went wrong</Text><Text muted>{message}</Text>{onRetry ? <Button kind="secondary" title="Try again" onPress={onRetry} /> : null}</Card>;
}
export function Offline({ onRetry }: { onRetry?: () => void }) {
  return <Card><Text v="heading">You're offline</Text><Text muted>Showing what we last saw. Your own location keeps queuing and syncs when you reconnect.</Text>{onRetry ? <Button kind="secondary" title="Retry" onPress={onRetry} /> : null}</Card>;
}
export function PermissionDenied({ what, why }: { what: string; why: string }) {
  return <Card><Text v="heading">{what} is off</Text><Text muted>{why}</Text><Button kind="secondary" title="Open Settings" onPress={() => Linking.openSettings()} /></Card>;
}
export function Unsupported({ feature, reason }: { feature: string; reason: string }) {
  return <Card><Text v="heading">{feature} isn't available here</Text><Text muted>{reason}</Text></Card>;
}
