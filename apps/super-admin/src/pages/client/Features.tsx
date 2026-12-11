import { useState } from "react";
import { Lock } from "lucide-react";
import { FeaturePicker } from "@/components/FeaturePicker";
import { Panel } from "@/components/ui";
import { SaveBar, usePatch } from "./parts";
import type { ClientDetail } from "@/lib/types";

const GROUPS = [
  { app: "admin", title: "Admin app" },
  { app: "rider", title: "Rider app" },
  { app: "both", title: "Admin and rider app" },
];

export function Features({ detail }: { detail: ClientDetail }) {
  const save = usePatch(detail.client.id);
  const [choices, setChoices] = useState<Record<string, boolean>>({});
  const byKey = new Map(detail.features.map((f) => [f.key, f]));
  const enabled = (key: string) => choices[key] ?? byKey.get(key)!.override ?? byKey.get(key)!.in_plan;
  const optional = detail.features.filter((f) => !f.is_core);
  const core = detail.features.filter((f) => f.is_core);
  const on = optional.filter((f) => f.is_available && enabled(f.key)).length;

  return (
    <form onSubmit={(e) => { e.preventDefault(); save.mutate({ features: choices }); }} className="space-y-4">
      <p className="rounded-lg border border-border bg-card px-5 py-4 text-sm shadow-card">
        <span className="font-semibold">{on} of {optional.length}</span> optional features are on.{" "}
        <span className="text-muted-foreground">
          A feature that matches the plan follows later plan changes. Switches take effect in the client's apps once
          client data is separated.
        </span>
      </p>

      {GROUPS.map(({ app, title }) => {
        const features = optional.filter((f) => f.app === app);
        return features.length > 0 && (
          <Panel key={app} title={title}>
            <FeaturePicker
              features={features}
              enabled={enabled}
              onChange={(key, next) => setChoices({ ...choices, [key]: next })}
              note={(key) => (enabled(key) === byKey.get(key)!.in_plan ? "Same as the plan" : "Changed for this client")}
            />
          </Panel>
        );
      })}

      {core.length > 0 && (
        <Panel title="Always on" description="Part of every plan.">
          <ul className="flex flex-wrap gap-2">
            {core.map((feature) => (
              <li key={feature.key} className="flex items-center gap-1.5 rounded-full bg-muted px-3 py-1.5 text-xs font-medium">
                <Lock className="h-3 w-3 text-muted-foreground" /> {feature.name}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <SaveBar save={save} />
    </form>
  );
}
