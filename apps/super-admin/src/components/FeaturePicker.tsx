import { Toggle } from "./ui";

export interface PickerFeature {
  key: string;
  name: string;
  app: string;
  is_core: boolean;
  is_available: boolean;
}

const APP: Record<string, string> = { admin: "Admin", rider: "Rider app", both: "Admin and rider app" };

/** Optional features as switches; core features are listed as always on. */
export function FeaturePicker({ features, enabled, onChange, note }: {
  features: PickerFeature[];
  enabled: (key: string) => boolean;
  onChange: (key: string, next: boolean) => void;
  note?: (key: string) => string | null;
}) {
  const core = features.filter((f) => f.is_core);
  return (
    <>
      <ul className="grid gap-2 md:grid-cols-2">
        {features.filter((f) => !f.is_core).map((feature) => (
          <li key={feature.key} className="flex items-center justify-between gap-3 rounded-lg border border-border px-4 py-3">
            <div>
              <p className="text-sm font-medium">{feature.name}</p>
              <p className="text-xs text-muted-foreground">
                {!feature.is_available ? "Switched off for all clients" : (note?.(feature.key) ?? APP[feature.app])}
              </p>
            </div>
            <Toggle
              label={feature.name}
              checked={feature.is_available && enabled(feature.key)}
              disabled={!feature.is_available}
              onChange={(next) => onChange(feature.key, next)}
            />
          </li>
        ))}
      </ul>
      {core.length > 0 && <p className="mt-4 text-muted-foreground">Always on: {core.map((f) => f.name).join(", ")}.</p>}
    </>
  );
}
