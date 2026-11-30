import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text as RNText, TextInput, View, type TextInputProps, type TextStyle, type ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { radius, typeScale, useTheme } from "./theme";

export function Screen({ children, scroll = true, padded = true }: { children: ReactNode; scroll?: boolean; padded?: boolean }) {
  const { t } = useTheme();
  const inner = <View style={{ padding: padded ? 16 : 0, gap: 14 }}>{children}</View>;
  return (
    <SafeAreaView edges={["left", "right", "bottom"]} style={{ flex: 1, backgroundColor: t.bg }}>
      {scroll ? <ScrollView contentContainerStyle={{ paddingBottom: 32 }} keyboardShouldPersistTaps="handled">{inner}</ScrollView> : inner}
    </SafeAreaView>
  );
}

type Variant = keyof typeof typeScale;
export function Text({ children, v = "body", muted, style, role, selectable }: { children: ReactNode; v?: Variant; muted?: boolean; style?: TextStyle; role?: "header" | "alert"; selectable?: boolean }) {
  const { t, scale } = useTheme();
  const s = typeScale[v];
  return (
    <RNText accessibilityRole={role} maxFontSizeMultiplier={2} selectable={selectable}
      style={[{ color: muted ? t.textMuted : t.text, fontSize: s.size * scale, lineHeight: s.lineHeight * scale, fontWeight: s.weight }, style]}>
      {children}
    </RNText>
  );
}

export function Button({ title, onPress, kind = "primary", disabled, loading, icon, a11yHint }: {
  title: string; onPress: () => unknown; kind?: "primary" | "secondary" | "danger" | "ghost"; disabled?: boolean; loading?: boolean; icon?: string; a11yHint?: string;
}) {
  const { t } = useTheme();
  const bg = kind === "primary" ? t.accent : kind === "danger" ? t.danger : kind === "secondary" ? t.surfaceAlt : "transparent";
  const fg = kind === "primary" ? t.onAccent : kind === "danger" ? t.onDanger : t.text;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={a11yHint} accessibilityState={{ disabled: !!disabled || !!loading, busy: !!loading }}
      disabled={disabled || loading}
      onPress={async () => { Haptics.selectionAsync().catch(() => {}); await onPress(); }}
      style={({ pressed }) => [styles.btn, { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.85 : 1, borderColor: kind === "ghost" ? t.border : "transparent" }]}>
      {loading ? <ActivityIndicator color={fg} /> : <RNText style={{ color: fg, fontWeight: "700", fontSize: 16 }}>{icon ? `${icon}  ` : ""}{title}</RNText>}
    </Pressable>
  );
}

export function Card({ children, style, onPress, label }: { children: ReactNode; style?: ViewStyle; onPress?: () => void; label?: string }) {
  const { t } = useTheme();
  const s = [{ backgroundColor: t.surface, borderColor: t.border, borderWidth: 1, borderRadius: radius.lg, padding: 16, gap: 8 }, style];
  return onPress ? <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={s}>{children}</Pressable> : <View style={s}>{children}</View>;
}

export function Field({ label, error, ...p }: TextInputProps & { label: string; error?: string | null }) {
  const { t, scale } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text v="heading">{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={t.textMuted} {...p}
        style={{ minHeight: 48, borderRadius: radius.md, borderWidth: 1, borderColor: error ? t.danger : t.border, backgroundColor: t.surface, color: t.text, paddingHorizontal: 14, fontSize: 16 * scale }} />
      {error ? <Text style={{ color: t.danger }} role="alert">{error}</Text> : null}
    </View>
  );
}

export function Badge({ label, tone = "neutral" }: { label: string; tone?: "neutral" | "good" | "warn" | "bad" }) {
  const { t } = useTheme();
  const bg = tone === "good" ? t.success : tone === "warn" ? t.warning : tone === "bad" ? t.danger : t.surfaceAlt;
  const fg = tone === "neutral" ? t.text : t.mode === "dark" ? "#101820" : "#fff";
  return <View style={{ backgroundColor: bg, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, alignSelf: "flex-start" }}><RNText style={{ color: fg, fontWeight: "700", fontSize: 12 }}>{label}</RNText></View>;
}

export function Row({ children, gap = 10 }: { children: ReactNode; gap?: number }) {
  return <View style={{ flexDirection: "row", alignItems: "center", gap, flexWrap: "wrap" }}>{children}</View>;
}

const styles = StyleSheet.create({ btn: { minHeight: 50, borderRadius: 999, alignItems: "center", justifyContent: "center", paddingHorizontal: 20, borderWidth: 1 } });
