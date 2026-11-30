import { router } from "expo-router";
import { Image, Pressable, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { Feather } from "@expo/vector-icons";
import { useTheme } from "./theme";

const MARK_DARK = require("../assets/brand/logo-mark-dark.png");
const MARK_LIGHT = require("../assets/brand/logo-mark-light.png");
const WORD_DARK = require("../assets/brand/wordmark-dark.png");
const WORD_LIGHT = require("../assets/brand/wordmark-light.png");
const MARK_RATIO = 600 / 487; // width / height of the extracted mark
const WORD_RATIO = 600 / 102;

/** Logo lockup: radar-house mark + "around you." wordmark (from the brand logo file). */
export function Lockup({ variant = "dark", height = 44 }: { variant?: "dark" | "light"; height?: number }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }} accessible accessibilityRole="image" accessibilityLabel="around you.">
      <Image source={variant === "dark" ? MARK_DARK : MARK_LIGHT} style={{ height, width: height * MARK_RATIO }} resizeMode="contain" />
      <Image source={variant === "dark" ? WORD_DARK : WORD_LIGHT} style={{ height: height * 0.62, width: height * 0.62 * WORD_RATIO }} resizeMode="contain" />
    </View>
  );
}

export function MarkOnly({ size = 64, variant = "dark" }: { size?: number; variant?: "dark" | "light" }) {
  return <Image source={variant === "dark" ? MARK_DARK : MARK_LIGHT} style={{ height: size, width: size * MARK_RATIO }} resizeMode="contain" accessibilityLabel="Around You" />;
}

/** Lime swoosh where the midnight header meets the page. */
function Wave({ bg }: { bg: string }) {
  const { width } = useWindowDimensions();
  const w = Math.max(width, 320);
  return (
    <Svg width={w} height={46} viewBox="0 0 400 46" preserveAspectRatio="none" style={{ marginTop: -1 }}>
      <Path d="M0 0 H400 V46 H0 Z" fill="#101820" />
      <Path d="M0 46 C120 46 230 34 300 18 C340 9 370 4 400 2 L400 24 C360 26 330 30 290 36 C220 44 120 46 0 46 Z" fill="#C6EC3C" />
      <Path d="M0 46 C130 46 225 42 290 36 C330 31 362 27 400 24 L400 46 Z" fill={bg} />
    </Svg>
  );
}

/** Tab-screen header: logo left, bell (with unread dot) and settings right, lime wave below. */
export function BrandHeader({ unread = false }: { unread?: boolean }) {
  const { t } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ backgroundColor: "#101820" }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 18, paddingBottom: 6, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Lockup height={48} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: 18 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={unread ? "Notifications, unread" : "Notifications"} hitSlop={10} onPress={() => router.push("/notifications")}>
            <Feather name="bell" size={25} color="#F6F7F4" />
            {unread && <View style={{ position: "absolute", top: -2, right: -3, width: 11, height: 11, borderRadius: 6, backgroundColor: "#C6EC3C", borderWidth: 2, borderColor: "#101820" }} />}
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Settings" hitSlop={10} onPress={() => router.push("/settings")}>
            <Feather name="settings" size={25} color="#F6F7F4" />
          </Pressable>
        </View>
      </View>
      <Wave bg={t.bg} />
    </View>
  );
}

/** Detail-screen header: back chevron + centered logo. Dark (midnight) or light. */
export function StackHeader({ variant = "light", back = true }: { variant?: "dark" | "light"; back?: boolean }) {
  const { t } = useTheme();
  const insets = useSafeAreaInsets();
  const dark = variant === "dark" || t.mode === "dark";
  return (
    <View style={{ backgroundColor: dark ? "#101820" : t.bg, paddingTop: insets.top + 6, paddingBottom: 10, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", justifyContent: "center" }}>
      {back && (
        <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={12} onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
          style={{ position: "absolute", left: 12, bottom: 14, width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: dark ? "transparent" : t.surfaceAlt }}>
          <Feather name="chevron-left" size={28} color={dark ? "#F6F7F4" : t.text} />
        </Pressable>
      )}
      <Lockup variant={dark ? "dark" : "light"} height={40} />
    </View>
  );
}
