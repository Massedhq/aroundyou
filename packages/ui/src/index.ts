/** Design tokens shared by mobile (React Native) and web (CSS variables). */
export const palette = {
  midnight: "#101820",
  lime: "#D8F46A",
  pearl: "#F6F7F4",
  slate: "#87939F",
  danger: "#FF5A4E",
  dangerDark: "#C62828",
  warning: "#F5B841",
  success: "#3FBF7F",
  info: "#5AA9FF",
} as const;

export interface Theme {
  mode: "light" | "dark";
  bg: string; surface: string; surfaceAlt: string; text: string; textMuted: string; border: string;
  accent: string; onAccent: string; danger: string; onDanger: string; warning: string; success: string;
}

/** Lime on pearl fails contrast, so in light mode accent fills use midnight with lime used as highlight only. */
export const lightTheme: Theme = {
  mode: "light", bg: palette.pearl, surface: "#FFFFFF", surfaceAlt: "#ECEEE9", text: palette.midnight, textMuted: "#5B6670",
  border: "#D9DDD6", accent: palette.midnight, onAccent: palette.lime, danger: palette.dangerDark, onDanger: "#FFFFFF",
  warning: "#8A5A00", success: "#1E7A4C",
};
export const darkTheme: Theme = {
  mode: "dark", bg: palette.midnight, surface: "#18232D", surfaceAlt: "#22303C", text: palette.pearl, textMuted: palette.slate,
  border: "#2C3A47", accent: palette.lime, onAccent: palette.midnight, danger: palette.danger, onDanger: palette.midnight,
  warning: palette.warning, success: palette.success,
};

export const radius = { sm: 8, md: 14, lg: 22, pill: 999 } as const;
export const space = (n: number) => n * 4;
export const type = {
  display: { size: 32, weight: "700" as const, lineHeight: 38 },
  title: { size: 22, weight: "700" as const, lineHeight: 28 },
  heading: { size: 17, weight: "600" as const, lineHeight: 22 },
  body: { size: 15, weight: "400" as const, lineHeight: 21 },
  caption: { size: 12, weight: "500" as const, lineHeight: 16 },
};

/** WCAG relative luminance contrast ratio. */
export function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const c = hex.replace("#", "").match(/.{2}/g)!.map((x) => parseInt(x, 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
  };
  const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}
