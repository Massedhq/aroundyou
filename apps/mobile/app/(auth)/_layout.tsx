import { Stack } from "expo-router";
import { useTheme } from "@/components/theme";
export default function AuthLayout() {
  const { t } = useTheme();
  return <Stack screenOptions={{ headerStyle: { backgroundColor: t.bg }, headerTintColor: t.text, headerShadowVisible: false, title: "", contentStyle: { backgroundColor: t.bg } }} />;
}
