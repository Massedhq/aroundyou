/** Design tokens shared by mobile (React Native) and web (CSS variables). Matches the Around You brand mockups. */
export const palette = {
  midnight: "#101820",
  midnightDeep: "#0B1117",
  lime: "#D8F46A",
  limeStrong: "#C6EC3C",
  limeSoft: "#EEF8C8",
  pearl: "#F6F7F4",
  slate: "#87939F",
  green: "#2E9E3E",
  greenDeep: "#1F7A2C",
  greenSoft: "#E7F5E4",
  red: "#D92D20",
  redSoft: "#FDECEA",
  purple: "#9B6BDE",
  blue: "#3B8BEB",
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
  /** Brand header is always midnight with the lime wave, in both modes. */
  header: string; onHeader: string;
  good: string; goodSoft: string; goodText: string; limeSoft: string; dangerSoft: string; shadow: string;
}

export const lightTheme: Theme = {
  mode: "light", bg: "#F3F4F1", surface: "#FFFFFF", surfaceAlt: "#EEF0EC", text: palette.midnight, textMuted: "#4F5A64",
  border: "#E3E6E1", accent: palette.lime, onAccent: palette.midnight, danger: palette.red, onDanger: "#FFFFFF",
  warning: "#8A5A00", success: palette.greenDeep,
  header: palette.midnight, onHeader: palette.pearl,
  good: palette.green, goodSoft: palette.greenSoft, goodText: palette.greenDeep, limeSoft: palette.limeSoft, dangerSoft: palette.redSoft, shadow: "#101820",
};
export const darkTheme: Theme = {
  mode: "dark", bg: palette.midnight, surface: "#18232D", surfaceAlt: "#22303C", text: palette.pearl, textMuted: palette.slate,
  border: "#2C3A47", accent: palette.lime, onAccent: palette.midnight, danger: palette.danger, onDanger: palette.midnight,
  warning: palette.warning, success: palette.success,
  header: palette.midnightDeep, onHeader: palette.pearl,
  good: palette.success, goodSoft: "#173326", goodText: "#8FE3B0", limeSoft: "#2A3417", dangerSoft: "#3A1C1A", shadow: "#000000",
};

export const radius = { sm: 10, md: 14, lg: 20, xl: 26, pill: 999 } as const;
export const space = (n: number) => n * 4;
export const type = {
  display: { size: 30, weight: "800" as const, lineHeight: 36 },
  title: { size: 24, weight: "800" as const, lineHeight: 30 },
  heading: { size: 18, weight: "800" as const, lineHeight: 24 },
  body: { size: 15, weight: "400" as const, lineHeight: 21 },
  caption: { size: 13, weight: "500" as const, lineHeight: 18 },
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
