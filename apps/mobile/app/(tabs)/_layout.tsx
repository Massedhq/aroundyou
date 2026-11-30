import { Tabs } from "expo-router";
import { Feather } from "@expo/vector-icons";
import { useTheme } from "@/components/theme";

type Glyph = keyof typeof Feather.glyphMap;
const icon = (name: Glyph) => ({ color, focused }: { color: unknown; focused: boolean }) => <Feather name={name} size={focused ? 25 : 23} color={String(color)} />;

/** Five primary tabs. Each tab screen draws the brand header itself. */
export default function TabsLayout() {
  const { t } = useTheme();
  return (
    <Tabs screenOptions={{
      headerShown: false,
      tabBarStyle: { backgroundColor: "#101820", borderTopColor: "#101820", height: 70, paddingTop: 6, paddingBottom: 10 },
      tabBarActiveTintColor: "#D8F46A", tabBarInactiveTintColor: "#87939F",
      tabBarLabelStyle: { fontWeight: "700", fontSize: 12 },
      sceneStyle: { backgroundColor: t.bg },
    }}>
      <Tabs.Screen name="index" options={{ title: "Home", tabBarIcon: icon("home") }} />
      <Tabs.Screen name="people" options={{ title: "People", tabBarIcon: icon("users") }} />
      <Tabs.Screen name="drive" options={{ title: "Drive", tabBarIcon: icon("navigation") }} />
      <Tabs.Screen name="cameras" options={{ title: "Cameras", tabBarIcon: icon("video") }} />
      <Tabs.Screen name="safety" options={{ title: "Safety", tabBarIcon: icon("shield") }} />
    </Tabs>
  );
}
