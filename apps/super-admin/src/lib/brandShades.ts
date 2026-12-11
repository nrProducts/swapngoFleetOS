// The same shading the client's admin app applies on its light theme, so the
// preview here matches. Keep in step with apps/admin/src/lib/brandTheme.ts.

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

export function brandShades(hex: string): { gradient: string; text: string } {
  const { h, s, l: chosen } = toHsl(hex);
  const l = Math.min(chosen, 60);
  const shade = (lightness: number) => `hsl(${h} ${s}% ${Math.max(0, Math.min(100, lightness))}%)`;
  const whiteContrast = 1.05 / (luminance(h, s, l) + 0.05);
  return {
    gradient: `linear-gradient(135deg, ${shade(l + 6)} 0%, ${shade(l - 8)} 100%)`,
    text: whiteContrast >= 2.2 ? "hsl(0 0% 100%)" : "hsl(0 0% 7%)",
  };
}
