import { router } from "expo-router";
import { Image, View } from "react-native";
import { Button, Screen, Text } from "@/components/ui";

export default function Welcome() {
  return (
    <Screen>
      <View style={{ alignItems: "center", gap: 12, marginTop: 40 }}>
        <Image source={require("../../assets/icon.png")} style={{ width: 96, height: 96, borderRadius: 48 }} accessibilityIgnoresInvertColors accessibilityLabel="Around You logo" />
        <Text v="display" role="header">around you.</Text>
        <Text muted style={{ textAlign: "center" }}>Everything that matters. All around you.</Text>
      </View>
      <View style={{ gap: 12, marginTop: 32 }}>
        <Text muted>Family location you control, open-source navigation, the cameras you already own, and one-tap SOS — in one private app.</Text>
        <Button title="Create account" onPress={() => router.push("/(auth)/register")} />
        <Button title="I have an account" kind="secondary" onPress={() => router.push("/(auth)/login")} />
      </View>
    </Screen>
  );
}
