import type { DisplayPreferences } from "./accessibility.ts";

const light = {
  background: "#F4F7FB", surface: "#FFFFFF", panel: "#F7F9FC", line: "#E1E8F0", controlLine: "#8A9CB3",
  heading: "#102A56", text: "#243247", muted: "#536174", accent: "#075DBA", accentTint: "#EAF3FF",
  onAccent: "#FFFFFF", focus: "#1D4ED8", camera: "#102A56", guide: "#FFFFFF",
  good: "#146039", waiting: "#754800", error: "#962329", errorTint: "#FFF0EF",
};
const dark: typeof light = {
  background: "#111925", surface: "#172337", panel: "#223049", line: "#3B4C65", controlLine: "#788CA8",
  heading: "#EEF4FF", text: "#E4ECF8", muted: "#AEBDD0", accent: "#95C4FF", accentTint: "#213A59",
  onAccent: "#111925", focus: "#FFD754", camera: "#000000", guide: "#FFFFFF",
  good: "#9BE6BD", waiting: "#FFDB82", error: "#FFBEC2", errorTint: "#462A37",
};
const contrast: typeof light = {
  background: "#000000", surface: "#000000", panel: "#111111", line: "#FFFFFF", controlLine: "#FFFFFF",
  heading: "#FFFFFF", text: "#FFFFFF", muted: "#FFFFFF", accent: "#FFFFFF", accentTint: "#111111",
  onAccent: "#000000", focus: "#FFFFFF", camera: "#000000", guide: "#FFFFFF",
  good: "#FFFFFF", waiting: "#FFFFFF", error: "#FFFFFF", errorTint: "#111111",
};

const visionPalettes = {
  protan: { good: "#004489", waiting: "#634508", error: "#742D82" },
  deutan: { good: "#075386", waiting: "#694300", error: "#72295C" },
  tritan: { good: "#11574A", waiting: "#562783", error: "#8A2A1E" },
  gray: { good: "#292929", waiting: "#4D4D4D", error: "#172033" },
};

const intensity = { mild: 0.45, medium: 0.8, strong: 1 };
const fontScale = { normal: 1, large: 1.15, extra: 1.35 };

function mixColors(from: string, to: string, weight: number) {
  const channels = [1, 3, 5].map(offset => {
    const start = parseInt(from.slice(offset, offset + 2), 16);
    const end = parseInt(to.slice(offset, offset + 2), 16);
    return Math.round(start + (end - start) * weight).toString(16).padStart(2, "0");
  });
  return ("#" + channels.join("")).toUpperCase();
}

export function resolveTheme(
  { appearance, vision, strength, size }: DisplayPreferences,
  systemScheme: "light" | "dark" | null | undefined,
  systemMoreContrast: boolean,
) {
  const mode = appearance === "auto" ? systemScheme ?? "light" : appearance;
  const base = mode === "contrast" ? contrast : mode === "dark" ? dark : light;
  const colors = appearance === "auto" && systemMoreContrast
    ? { ...base, line: base.text, controlLine: base.text, muted: base.text }
    : base;
  const visionPalette = mode === "contrast" || vision === "standard" ? null : visionPalettes[vision];
  const semanticBorder = (tone: keyof typeof visionPalettes.protan) =>
    visionPalette ? mixColors(colors[tone], visionPalette[tone], intensity[strength]) : colors[tone];
  const scaleText = (value: number) => Math.round(value * fontScale[size] * 100) / 100;

  return {
    mode, colors, scaleText,
    statusBar: mode === "light" ? "dark" as const : "light" as const,
    monochromeLogo: mode !== "light",
    semantic: { good: semanticBorder("good"), waiting: semanticBorder("waiting"), error: semanticBorder("error") },
  };
}

export type AccessibilityTheme = ReturnType<typeof resolveTheme>;
