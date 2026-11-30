import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import { darkTheme, lightTheme, radius, type as typeScale, type Theme } from "@around-you/ui";

type Pref = "system" | "light" | "dark";
interface Ctx { t: Theme; scale: number; pref: Pref; setPref: (p: Pref) => void; setScale: (n: number) => void }
const ThemeCtx = createContext<Ctx | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const [pref, setPref] = useState<Pref>("system");
  const [scale, setScale] = useState(1);
  const t = (pref === "system" ? system : pref) === "dark" ? darkTheme : lightTheme;
  const v = useMemo(() => ({ t, scale, pref, setPref, setScale }), [t, scale, pref]);
  return <ThemeCtx.Provider value={v}>{children}</ThemeCtx.Provider>;
}
export function useTheme() {
  const c = useContext(ThemeCtx);
  if (!c) throw new Error("ThemeProvider missing");
  return c;
}
export { radius, typeScale };
