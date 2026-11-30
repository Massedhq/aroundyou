import { describe, expect, it } from "vitest";
import { contrast, darkTheme, lightTheme } from "./index";

describe("accessible color contrast (WCAG AA 4.5:1 for body text)", () => {
  for (const t of [lightTheme, darkTheme]) {
    it(`${t.mode}: text on bg/surface`, () => {
      expect(contrast(t.text, t.bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.text, t.surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.textMuted, t.bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.onAccent, t.accent)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.onDanger, t.danger)).toBeGreaterThanOrEqual(4.5);
    });
  }
});
