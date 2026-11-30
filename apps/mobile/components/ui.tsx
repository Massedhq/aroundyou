import type { ReactNode } from "react";
import { ActivityIndicator, Image, Platform, Pressable, ScrollView, StyleSheet, Switch, Text as RNText, TextInput, View, type ImageSourcePropType, type TextInputProps, type TextStyle, type ViewStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { BrandHeader, StackHeader } from "./brand";
import { radius, typeScale, useTheme } from "./theme";

export type IconName = keyof typeof Feather.glyphMap;
export type MciName = keyof typeof MaterialCommunityIcons.glyphMap;

export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color?: string }) {
  const { t } = useTheme();
  return <Feather name={name} size={size} color={color ?? t.text} accessibilityElementsHidden importantForAccessibility="no" />;
}

/**
 * Page shell. header="brand" → midnight logo header with lime wave (tab screens).
 * header="stack" (default) → back chevron + centered logo. header="none" → nothing.
 */
export function Screen({ children, scroll = true, padded = true, header = "stack", headerVariant = "light", unread, footer }: {
  children: ReactNode; scroll?: boolean; padded?: boolean; header?: "brand" | "stack" | "none"; headerVariant?: "dark" | "light"; unread?: boolean; footer?: ReactNode;
}) {
  const { t } = useTheme();
  const inner = <View style={{ paddingHorizontal: padded ? 16 : 0, paddingTop: header === "brand" ? 4 : 8, gap: 14 }}>{children}</View>;
  return (
    <View style={{ flex: 1, backgroundColor: header === "none" ? "transparent" : t.bg }}>
      {header === "brand" ? <BrandHeader unread={unread} /> : header === "stack" ? <StackHeader variant={headerVariant} /> : null}
      <SafeAreaView edges={header === "none" ? ["top", "left", "right", "bottom"] : ["left", "right", "bottom"]} style={{ flex: 1 }}>
        {scroll ? <ScrollView contentContainerStyle={{ paddingBottom: 32 }} keyboardShouldPersistTaps="handled">{inner}</ScrollView> : <View style={{ flex: 1 }}>{inner}</View>}
        {footer ? <View style={{ paddingHorizontal: 16, paddingBottom: 10 }}>{footer}</View> : null}
      </SafeAreaView>
    </View>
  );
}

type Variant = keyof typeof typeScale;
export function Text({ children, v = "body", muted, style, role, selectable, center }: {
  children: ReactNode; v?: Variant; muted?: boolean; style?: TextStyle; role?: "header" | "alert"; selectable?: boolean; center?: boolean;
}) {
  const { t, scale } = useTheme();
  const s = typeScale[v];
  return (
    <RNText accessibilityRole={role} maxFontSizeMultiplier={2} selectable={selectable}
      style={[{ color: muted ? t.textMuted : t.text, fontSize: s.size * scale, lineHeight: s.lineHeight * scale, fontWeight: s.weight, letterSpacing: s.weight === "800" ? -0.3 : 0, textAlign: center ? "center" : undefined }, style]}>
      {children}
    </RNText>
  );
}

/** Page title block, optionally with a leading icon or badge graphic (as in "Connected homes"). */
export function PageTitle({ title, subtitle, icon, graphic, center }: { title: string; subtitle?: string; icon?: IconName; graphic?: ReactNode; center?: boolean }) {
  return (
    <View style={{ flexDirection: center ? "column" : "row", alignItems: center ? "center" : "flex-start", gap: 14, marginTop: 6, marginBottom: 2 }}>
      {graphic ?? (icon ? <View style={{ paddingTop: 4 }}><Icon name={icon} size={30} /></View> : null)}
      <View style={{ flex: center ? undefined : 1, gap: 4 }}>
        <Text v="title" role="header" center={center}>{title}</Text>
        {subtitle ? <Text muted center={center}>{subtitle}</Text> : null}
      </View>
    </View>
  );
}

export function SectionTitle({ title, icon, action }: { title: string; icon?: IconName; action?: ReactNode }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 6 }}>
      {icon && <Icon name={icon} size={24} />}
      <Text v="heading" role="header" style={{ flex: 1, fontSize: 19 }}>{title}</Text>
      {action}
    </View>
  );
}

type ButtonKind = "primary" | "secondary" | "outline" | "danger" | "dangerSolid" | "ghost" | "dark";
export function Button({ title, onPress, kind = "primary", disabled, loading, icon, a11yHint, compact }: {
  title: string; onPress: () => unknown; kind?: ButtonKind; disabled?: boolean; loading?: boolean; icon?: IconName; a11yHint?: string; compact?: boolean;
}) {
  const { t } = useTheme();
  const st: Record<ButtonKind, { bg: string; fg: string; border: string }> = {
    primary: { bg: t.accent, fg: t.onAccent, border: t.accent },
    secondary: { bg: t.surface, fg: t.text, border: t.border },
    outline: { bg: "transparent", fg: t.goodText, border: t.good },
    danger: { bg: t.dangerSoft, fg: t.danger, border: t.danger },
    dangerSolid: { bg: t.mode === "dark" ? "#FF5A4E" : "#D92D20", fg: t.mode === "dark" ? "#101820" : "#FFFFFF", border: "transparent" },
    ghost: { bg: "transparent", fg: t.text, border: "transparent" },
    dark: { bg: "#101820", fg: "#F6F7F4", border: "#101820" },
  };
  const c = st[kind];
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityHint={a11yHint} accessibilityState={{ disabled: !!disabled || !!loading, busy: !!loading }}
      disabled={disabled || loading}
      onPress={async () => { Haptics.selectionAsync().catch(() => {}); await onPress(); }}
      style={({ pressed }) => [compact ? styles.btnCompact : styles.btn, { backgroundColor: c.bg, borderColor: c.border, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 }]}>
      {loading ? <ActivityIndicator color={c.fg} /> : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          {icon && <Feather name={icon} size={compact ? 18 : 22} color={c.fg} />}
          <RNText style={{ color: c.fg, fontWeight: "800", fontSize: compact ? 15 : 18 }}>{title}</RNText>
        </View>
      )}
    </Pressable>
  );
}

export function Card({ children, style, onPress, label, tone }: { children: ReactNode; style?: ViewStyle; onPress?: () => void; label?: string; tone?: "good" | "lime" | "danger" }) {
  const { t } = useTheme();
  const toneBg = tone === "good" ? t.goodSoft : tone === "lime" ? t.limeSoft : tone === "danger" ? t.dangerSoft : t.surface;
  const toneBorder = tone === "good" ? t.good + "66" : tone === "lime" ? "#C6EC3C" : tone === "danger" ? t.danger : t.border;
  const s: ViewStyle[] = [{
    backgroundColor: toneBg, borderColor: toneBorder, borderWidth: 1, borderRadius: radius.lg, padding: 16, gap: 8,
    ...(t.mode === "light" ? Platform.select({ ios: { shadowColor: t.shadow, shadowOpacity: 0.07, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } }, android: { elevation: 2 }, default: {} }) : {}),
  }, style ?? {}];
  return onPress ? <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [...s, { opacity: pressed ? 0.9 : 1 }]}>{children}</Pressable> : <View style={s}>{children}</View>;
}

export function Field({ label, error, icon, ...p }: TextInputProps & { label: string; error?: string | null; icon?: IconName }) {
  const { t, scale } = useTheme();
  return (
    <View style={{ flexDirection: "row", gap: 12 }}>
      {icon && <View style={{ paddingTop: 2 }}><Icon name={icon} size={26} color={t.mode === "dark" ? t.text : "#1D5FBF"} /></View>}
      <View style={{ flex: 1, gap: 6 }}>
        <Text v="heading" style={{ fontSize: 16 * scale }}>{label}</Text>
        <TextInput accessibilityLabel={label} placeholderTextColor={t.textMuted} {...p}
          style={[{ minHeight: 50, borderRadius: radius.md, borderWidth: 1, borderColor: error ? t.danger : t.border, backgroundColor: t.surface, color: t.text, paddingHorizontal: 14, fontSize: 16 * scale }, p.style as TextStyle]} />
        {error ? <Text style={{ color: t.danger }} role="alert">{error}</Text> : null}
      </View>
    </View>
  );
}

/** Generic pill. tone=good → light green with a check (e.g. "Sharing active"). */
export function Badge({ label, tone = "neutral", icon }: { label: string; tone?: "neutral" | "good" | "warn" | "bad" | "lime"; icon?: IconName }) {
  const { t } = useTheme();
  const map = {
    neutral: { bg: t.surfaceAlt, fg: t.text },
    good: { bg: t.goodSoft, fg: t.goodText },
    warn: { bg: t.mode === "dark" ? "#3A2E12" : "#FFF3D6", fg: t.mode === "dark" ? "#F5B841" : "#7A4D00" },
    bad: { bg: t.dangerSoft, fg: t.danger },
    lime: { bg: t.limeSoft, fg: t.goodText },
  }[tone];
  return (
    <View style={{ backgroundColor: map.bg, paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999, alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 0 }}>
      {tone === "good" && !icon ? <MaterialCommunityIcons name="check-circle" size={18} color={t.good} /> : icon ? <Feather name={icon} size={15} color={map.fg} /> : null}
      <RNText numberOfLines={1} style={{ color: map.fg, fontWeight: "700", fontSize: 14 }}>{label}</RNText>
    </View>
  );
}

/** "● Live" pill — dark translucent over images, lime-soft on cards. */
export function LivePill({ onImage = true, label = "Live", live = true }: { onImage?: boolean; label?: string; live?: boolean }) {
  const { t } = useTheme();
  return (
    <View accessibilityLabel={label} style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, alignSelf: "flex-start", backgroundColor: onImage ? "rgba(16,24,32,0.78)" : t.limeSoft }}>
      <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: live ? "#3BC14A" : "#87939F" }} />
      <RNText style={{ color: onImage ? "#FFFFFF" : t.goodText, fontWeight: "700", fontSize: 14 }}>{label}</RNText>
    </View>
  );
}

export function Row({ children, gap = 10, between }: { children: ReactNode; gap?: number; between?: boolean }) {
  return <View style={{ flexDirection: "row", alignItems: "center", gap, flexWrap: "wrap", justifyContent: between ? "space-between" : undefined }}>{children}</View>;
}

/** Round colored tile with a house (or other) icon — "My Home", "Sister's Home". */
export function IconBadge({ icon = "home", color, size = 52, mci }: { icon?: IconName; color?: string; size?: number; mci?: MciName }) {
  const { t } = useTheme();
  const bg = color ?? "#D8F46A";
  const fg = color ? "#FFFFFF" : "#101820";
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, alignItems: "center", justifyContent: "center", borderWidth: color ? 0 : 3, borderColor: t.mode === "dark" ? "#22303C" : "#F1F8D8" }}>
      {mci ? <MaterialCommunityIcons name={mci} size={size * 0.5} color={fg} /> : <Feather name={icon} size={size * 0.46} color={fg} />}
    </View>
  );
}

/** Rounded-square icon tile (dark list style from the main navigation design). */
export function IconTile({ icon, size = 56 }: { icon: IconName; size?: number }) {
  const { t } = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: 16, backgroundColor: t.mode === "dark" ? "#0F1A22" : "#101820", alignItems: "center", justifyContent: "center" }}>
      <Feather name={icon} size={size * 0.44} color="#D8F46A" />
    </View>
  );
}

export function ListRow({ title, subtitle, left, right, onPress, label }: { title: string; subtitle?: string; left?: ReactNode; right?: ReactNode; onPress?: () => void; label?: string }) {
  const { t } = useTheme();
  const body = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 10 }}>
      {left}
      <View style={{ flex: 1, gap: 2 }}>
        <Text v="heading">{title}</Text>
        {subtitle ? <Text muted>{subtitle}</Text> : null}
      </View>
      {right ?? (onPress ? <Feather name="chevron-right" size={24} color={t.text} /> : null)}
    </View>
  );
  return onPress ? <Pressable accessibilityRole="button" accessibilityLabel={label ?? title} onPress={onPress}>{body}</Pressable> : body;
}

export function Toggle({ value, onValueChange, label }: { value: boolean; onValueChange: (v: boolean) => void; label: string }) {
  return <Switch value={value} onValueChange={onValueChange} accessibilityLabel={label} trackColor={{ false: "#D5D9D3", true: "#3BC14A" }} thumbColor="#FFFFFF" ios_backgroundColor="#D5D9D3" />;
}

/** Radio option; the selected row gets the lime highlight band. */
export function RadioRow({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const { t } = useTheme();
  return (
    <Pressable accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={label} onPress={onPress}
      style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 11, paddingHorizontal: 12, borderRadius: 12, backgroundColor: selected ? t.limeSoft : "transparent" }}>
      <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: selected ? "#2E9E3E" : t.textMuted, alignItems: "center", justifyContent: "center", backgroundColor: selected ? "#2E9E3E" : "transparent" }}>
        {selected && <View style={{ width: 11, height: 11, borderRadius: 6, backgroundColor: "#D8F46A" }} />}
      </View>
      <Text style={{ fontSize: 17 }}>{label}</Text>
    </Pressable>
  );
}

export function CheckRow({ label, checked, onPress, left, disabled, hint }: { label: string; checked: boolean; onPress: () => void; left?: ReactNode; disabled?: boolean; hint?: string }) {
  const { t } = useTheme();
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked, disabled }} accessibilityLabel={label} accessibilityHint={hint} onPress={disabled ? undefined : onPress}
      style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 9, opacity: disabled ? 0.45 : 1 }}>
      {left}
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 17 }}>{label}</Text>
        {hint ? <Text muted v="caption">{hint}</Text> : null}
      </View>
      <View style={{ width: 28, height: 28, borderRadius: 7, borderWidth: 2, borderColor: checked ? "#3BA33F" : t.textMuted, backgroundColor: checked ? "#3BA33F" : "transparent", alignItems: "center", justifyContent: "center" }}>
        {checked && <Feather name="check" size={20} color="#FFFFFF" />}
      </View>
    </Pressable>
  );
}

/** Leading-check variant used in "What can they access?" */
export function CheckLead({ label, checked, onPress, disabled, hint }: { label: string; checked: boolean; onPress: () => void; disabled?: boolean; hint?: string }) {
  const { t } = useTheme();
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked, disabled }} accessibilityLabel={label} accessibilityHint={hint} onPress={disabled ? undefined : onPress}
      style={{ flexDirection: "row", alignItems: "center", gap: 16, paddingVertical: 8, opacity: disabled ? 0.45 : 1 }}>
      <View style={{ width: 28, height: 28, borderRadius: 7, borderWidth: 2, borderColor: checked ? "#3BA33F" : t.textMuted, backgroundColor: checked ? "#3BA33F" : "transparent", alignItems: "center", justifyContent: "center" }}>
        {checked && <Feather name="check" size={20} color="#FFFFFF" />}
      </View>
      <View style={{ flex: 1 }}><Text style={{ fontSize: 17 }}>{label}</Text>{hint ? <Text muted v="caption">{hint}</Text> : null}</View>
    </Pressable>
  );
}

export function Avatar({ name, uri, size = 46 }: { name: string; uri?: string | null; size?: number }) {
  const initials = name.split(" ").map((p) => p[0]).join("").slice(0, 2).toUpperCase();
  const hues = ["#9B6BDE", "#3B8BEB", "#2E9E3E", "#E08A2E", "#D9488B"];
  const color = hues[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % hues.length];
  return uri ? <Image source={{ uri } as ImageSourcePropType} style={{ width: size, height: size, borderRadius: size / 2 }} accessibilityLabel={name} /> : (
    <View accessibilityLabel={name} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, alignItems: "center", justifyContent: "center" }}>
      <RNText style={{ color: "#fff", fontWeight: "800", fontSize: size * 0.38 }}>{initials}</RNText>
    </View>
  );
}

/** Status banner: big shield + vertical divider + title/body (e.g. "Sharing active"). */
export function StatusBanner({ title, body, tone = "good", mci = "shield-check" }: { title: string; body: string; tone?: "good" | "neutral" | "warn"; mci?: MciName }) {
  const { t } = useTheme();
  const fg = tone === "good" ? t.goodText : tone === "warn" ? "#7A4D00" : t.text;
  const iconColor = tone === "good" ? "#2E9E3E" : tone === "warn" ? "#C98A00" : t.textMuted;
  return (
    <Card tone={tone === "good" ? "good" : undefined} style={{ flexDirection: "row", alignItems: "center", gap: 16, paddingVertical: 18 }}>
      <MaterialCommunityIcons name={mci} size={52} color={iconColor} />
      <View style={{ width: 1.5, alignSelf: "stretch", backgroundColor: tone === "good" ? "#2E9E3E55" : t.border }} />
      <View style={{ flex: 1, gap: 4 }} accessibilityLiveRegion="polite">
        <Text v="title" style={{ color: fg, fontSize: 24 }}>{title}</Text>
        <Text style={{ color: fg }}>{body}</Text>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  btn: { minHeight: 60, borderRadius: 18, alignItems: "center", justifyContent: "center", paddingHorizontal: 20, borderWidth: 1.5 },
  btnCompact: { minHeight: 44, borderRadius: 14, alignItems: "center", justifyContent: "center", paddingHorizontal: 16, borderWidth: 1.5 },
});
