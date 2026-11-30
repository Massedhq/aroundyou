import { Tabs, router } from "expo-router";
import { Pressable, Text as RNText, type ColorValue } from "react-native";
import { useTheme } from "@/components/theme";

const icon = (glyph: string) => ({ color }: { color: ColorValue }) => <RNText style={{ color, fontSize: 20 }} accessibilityElementsHidden>{glyph}</RNText>;

export default function TabsLayout() {
  const { t } = useTheme();
  const headerRight = () => (
    <Pressable accessibilityRole="button" accessibilityLabel="Notifications" onPress={() => router.push("/notifications")} style={{ paddingHorizontal: 16 }}>
      <RNText style={{ fontSize: 20, color: t.text }}>🔔</RNText>
    </Pressable>
  );
  const headerLeft = () => (
    <Pressable accessibilityRole="button" accessibilityLabel="Settings" onPress={() => router.push("/settings")} style={{ paddingHorizontal: 16 }}>
      <RNText style={{ fontSize: 20, color: t.text }}>⚙︎</RNText>
    </Pressable>
  );
  return (
    <Tabs screenOptions={{
      headerStyle: { backgroundColor: t.bg }, headerTintColor: t.text, headerShadowVisible: false, headerRight, headerLeft,
      tabBarStyle: { backgroundColor: t.surface, borderTopColor: t.border, height: 64, paddingBottom: 8 },
      tabBarActiveTintColor: t.mode === "dark" ? t.accent : t.text, tabBarInactiveTintColor: t.textMuted,
      tabBarLabelStyle: { fontWeight: "700", fontSize: 12 },
    }}>
      <Tabs.Screen name="index" options={{ title: "Home", tabBarIcon: icon("◎") }} />
      <Tabs.Screen name="people" options={{ title: "People", tabBarIcon: icon("◉") }} />
      <Tabs.Screen name="drive" options={{ title: "Drive", tabBarIcon: icon("➤") }} />
      <Tabs.Screen name="cameras" options={{ title: "Cameras", tabBarIcon: icon("▣") }} />
      <Tabs.Screen name="safety" options={{ title: "Safety", tabBarIcon: icon("✚") }} />
    </Tabs>
  );
}
