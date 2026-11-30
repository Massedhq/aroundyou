import { router } from "expo-router";
import { Image, View } from "react-native";
import { Button, Screen, Text } from "@/components/ui";

export default function Welcome() {
  return (
    <View style={{ flex: 1, backgroundColor: "#101820" }}>
      <Screen header="none">
        <View style={{ alignItems: "center", gap: 14, marginTop: 36 }}>
          <Image source={require("../../assets/brand/logo-full-dark.png")} style={{ width: 270, height: 276 }} resizeMode="contain" accessibilityLabel="around you." />
          <Text v="heading" center style={{ color: "#F6F7F4" }}>Everything that matters. All around you.</Text>
        </View>
        <View style={{ gap: 12, marginTop: 28 }}>
          <Text center style={{ color: "#B8C1C9" }}>Family location you control, open-source navigation, the cameras you already own, and one-tap SOS — in one private app.</Text>
          <Button title="Create account" icon="user-plus" onPress={() => router.push("/(auth)/register")} />
          <Button kind="dark" title="I have an account" onPress={() => router.push("/(auth)/login")} />
        </View>
      </Screen>
    </View>
  );
}
