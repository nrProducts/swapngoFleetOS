/**
 * Repaints the console in a client's own colour by overriding the theme
 * variables from index.css. Status colours (success, warning, danger, info)
 * keep their meaning and are left alone.
 */
export type ThemeMode = "light" | "dark";

function toHsl(hex: string): { h: number; s: number; l: number } {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l: Math.round(l * 100) };
  const s = d / (1 - Math.abs(2 * l - 1));
  const sector = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: Math.round(sector * 60), s: Math.round(s * 100), l: Math.round(l * 100) };
}

/** WCAG relative luminance of an HSL colour. */
function luminance(h: number, s: number, l: number): number {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    const c = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(8) + 0.0722 * channel(4);
}

const clamp = (n: number) => Math.max(0, Math.min(100, n));

export function brandVariables(hex: string, mode: ThemeMode): Record<string, string> {
  const { h, s, l: chosen } = toHsl(hex);
  const dark = mode === "dark";
  // A very dark colour would vanish on the dark theme, and a very pale one on white.
  const l = dark ? Math.max(chosen, 55) : Math.min(chosen, 60);
  const tint = (lightness: number, maxSaturation: number) =>
    `${h} ${Math.min(s, maxSaturation)}% ${clamp(lightness)}%`;
  const shade = (lightness: number) => `hsl(${h} ${s}% ${clamp(lightness)}%)`;
  const whiteContrast = 1.05 / (luminance(h, s, l) + 0.05);

  return {
    "--primary": `${h} ${s}% ${l}%`,
    "--primary-hover": `${h} ${s}% ${clamp(l - 8)}%`,
    "--primary-pressed": `${h} ${s}% ${clamp(l - 8)}%`,
    "--primary-foreground": whiteContrast >= 2.2 ? "0 0% 100%" : "0 0% 7%",
    "--brand-from": shade(l + 6),
    "--brand-to": shade(l - 8),
    "--brand-from-hover": shade(l + 2),
    "--brand-to-hover": shade(l - 12),
    "--ring": `${h} ${s}% ${l}%`,
    "--secondary": tint(dark ? 22 : 90, 40),
    "--secondary-foreground": tint(dark ? 85 : 22, 39),
    "--accent": tint(dark ? 20 : 95, 45),
    "--accent-foreground": tint(dark ? 85 : 26, 39),
    // The faintly tinted greys of the page and its hairlines.
    "--background": tint(dark ? 7 : 92, 9),
    "--card-hover": tint(dark ? 14 : 96, 13),
    "--border": tint(dark ? 18 : 91, 13),
    "--input": tint(dark ? 18 : 91, 13),
  };
}
