// Price per vehicle, limits and included features for each plan.
import { FormEvent, InputHTMLAttributes, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FeaturePicker } from "@/components/FeaturePicker";
import { Button, Dialog, DialogFooter, Field, Loaded, Notice, Panel } from "@/components/ui";
import { api } from "@/lib/api";
import { limit, money, numberOrNull } from "@/lib/format";
import { useFormErrors } from "@/lib/useSave";
import type { Feature, Plan } from "@/lib/types";

export default function Plans() {
  const plans = useQuery({ queryKey: ["plans"], queryFn: () => api.get<Plan[]>("/plans") });
  const features = useQuery({ queryKey: ["features"], queryFn: () => api.get<Feature[]>("/features") });
  const [editing, setEditing] = useState<Plan | null>(null);

  return (
    <>
      <Loaded query={plans}>
        {(list) => (
          <div className="grid gap-4 lg:grid-cols-3">
            {list.map((plan) => (
              <Panel key={plan.key} className="flex flex-col [&>div]:flex [&>div]:flex-1 [&>div]:flex-col" title={plan.name} action={<span className="text-muted-foreground">{plan.client_count} client{plan.client_count === 1 ? "" : "s"}</span>}>
                <p className="text-2xl font-bold tracking-tight">{money(plan.price_per_vehicle)}</p>
                <p className="text-muted-foreground">per vehicle per month</p>
                <p className="mt-3 min-h-10">{plan.description}</p>
                <dl className="mt-4 space-y-2">
                  {([["Vehicles", plan.max_vehicles], ["Riders", plan.max_riders], ["Staff", plan.max_staff]] as const).map(([label, value]) => (
                    <div key={label} className="flex justify-between rounded-lg bg-muted px-4 py-2.5">
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className="font-medium">{limit(value)}</dd>
                    </div>
                  ))}
                </dl>
                <h3 className="mt-4 text-sm font-semibold">Optional features</h3>
                <p className="mb-5 mt-1 text-muted-foreground">
                  {features.data?.filter((f) => plan.features.includes(f.key)).map((f) => f.name).join(", ") || "None selected"}
                </p>
                <Button className="mt-auto w-full" disabled={!features.data} onClick={() => setEditing(plan)}>
                  Configure {plan.name}
                </Button>
              </Panel>
            ))}
          </div>
        )}
      </Loaded>
      <Dialog open={!!editing} onClose={() => setEditing(null)} title={`Configure ${editing?.name ?? ""}`}
        description="Applies to every client on this plan, except where a client has its own price, limit or feature choice.">
        {editing && features.data && <PlanForm plan={editing} features={features.data} onDone={() => setEditing(null)} />}
      </Dialog>
    </>
  );
}

function PlanForm({ plan, features, onDone }: { plan: Plan; features: Feature[]; onDone: () => void }) {
  const str = (value: number | null) => (value === null ? "" : String(value));
  const [form, setForm] = useState({
    name: plan.name,
    description: plan.description ?? "",
    price_per_vehicle: str(plan.price_per_vehicle),
    max_vehicles: str(plan.max_vehicles),
    max_riders: str(plan.max_riders),
    max_staff: str(plan.max_staff),
  });
  const [included, setIncluded] = useState(() => new Set(plan.features));
  const save = useFormErrors(async () => {
    await api.put(`/plans/${plan.key}`, {
      name: form.name,
      description: form.description,
      price_per_vehicle: numberOrNull(form.price_per_vehicle),
      max_vehicles: numberOrNull(form.max_vehicles),
      max_riders: numberOrNull(form.max_riders),
      max_staff: numberOrNull(form.max_staff),
      features: [...included],
    });
    onDone();
  }, { failed: "Could not save the plan", saved: "Plan saved" });

  const input = (key: keyof typeof form, label: string, extra: InputHTMLAttributes<HTMLInputElement>) => (
    <Field label={label} error={save.fields[key]}>
      {(p) => <input {...p} {...extra} className="field" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />}
    </Field>
  );

  return (
    <form onSubmit={(e: FormEvent) => { e.preventDefault(); save.mutate(undefined); }} className="space-y-4">
      {input("name", "Plan name", { required: true, maxLength: 60 })}
      {input("description", "Short description", { maxLength: 500 })}
      {input("price_per_vehicle", "Price per vehicle per month (₹)", { type: "number", min: 0, step: "0.01" })}
      <div className="grid grid-cols-3 gap-3">
        {input("max_vehicles", "Max vehicles", { type: "number", min: 1, step: 1 })}
        {input("max_riders", "Max riders", { type: "number", min: 1, step: 1 })}
        {input("max_staff", "Max staff", { type: "number", min: 1, step: 1 })}
      </div>
      <p className="text-xs text-muted-foreground">Leave a limit empty for unlimited.</p>
      <div className="[&_ul]:grid-cols-1">
        <p className="mb-2 font-medium">Included features</p>
        <FeaturePicker
          features={features}
          enabled={(key) => included.has(key)}
          onChange={(key, on) =>
            setIncluded((current) => {
              const next = new Set(current);
              if (on) next.add(key);
              else next.delete(key);
              return next;
            })
          }
        />
      </div>
      {save.error && <Notice tone="danger">{save.error.message}</Notice>}
      <DialogFooter>
        <Button variant="soft" onClick={onDone}>Cancel</Button>
        <Button type="submit" busy={save.isPending}>Save plan</Button>
      </DialogFooter>
    </form>
  );
}
