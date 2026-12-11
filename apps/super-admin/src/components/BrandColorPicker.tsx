// A client's colour: ready-made samples, any other colour, and a preview of the
// shades their admin app builds from it.
import { LayoutDashboard } from "lucide-react";
import { cn } from "@/lib/format";
import { brandShades } from "@/lib/brandShades";

const SAMPLES = [
  ["Emerald", "#26B55F"],
  ["Bright green", "#12D84A"],
  ["Teal", "#0F9D8A"],
  ["Sky blue", "#1E8FE6"],
  ["Royal blue", "#2F62E0"],
  ["Indigo", "#5B50E0"],
  ["Purple", "#8B42D6"],
  ["Pink", "#DB3078"],
  ["Red", "#E03A3A"],
  ["Orange", "#F0761A"],
  ["Amber", "#F2B01E"],
  ["Black", "#111111"],
] as const;

export function BrandColorPicker({ value, onChange, id, preview: showPreview = true, ...field }: {
  value: string;
  onChange: (hex: string) => void;
  id: string;
  /** Off where the page draws its own, larger preview. */
  preview?: boolean;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}) {
  const preview = brandShades(value);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
        {SAMPLES.map(([name, hex]) => {
          const shades = brandShades(hex);
          const selected = value.toLowerCase() === hex.toLowerCase();
          return (
            <button
              key={hex}
              type="button"
              aria-pressed={selected}
              onClick={() => onChange(hex)}
              className={cn(
                "h-11 rounded-full px-2 text-xs font-semibold ring-offset-2 ring-offset-background transition",
                selected ? "ring-2 ring-foreground" : "hover:opacity-90",
              )}
              style={{ backgroundImage: shades.gradient, color: shades.text }}
            >
              {name}
            </button>
          );
        })}
      </div>

      <div className="grid items-center gap-3 sm:grid-cols-2">
        <label className="flex items-center gap-3 text-sm text-muted-foreground">
          <input
            {...field}
            id={id}
            type="color"
            className="field h-12 w-20 cursor-pointer p-2"
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
          <span>Any other colour <span className="font-mono text-foreground">{value.toUpperCase()}</span></span>
        </label>

        {showPreview && (
          <div className="rounded-xl border border-border p-2" aria-label="Preview of the menu in the client's admin app">
            <div
              className="flex h-11 items-center gap-3 rounded-full px-4 text-sm font-semibold"
              style={{ backgroundImage: preview.gradient, color: preview.text }}
            >
              <LayoutDashboard className="h-4 w-4" /> Dashboard
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
