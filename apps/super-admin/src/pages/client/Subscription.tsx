import { FormEvent, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { InvoiceTable } from "@/components/InvoiceTable";
import { Button, Dialog, DialogFooter, Field, Notice, Panel } from "@/components/ui";
import { api } from "@/lib/api";
import { cn, dateInDays, day, limit, money, numberOrNull, trialDaysLeft } from "@/lib/format";
import { useFormErrors } from "@/lib/useSave";
import { price, SaveBar, usePatch } from "./parts";
import type { ClientDetail, Plan } from "@/lib/types";

export function Subscription({ detail }: { detail: ClientDetail }) {
  const { client, subscription, plan, invoices } = detail;
  const plans = useQuery({ queryKey: ["plans"], queryFn: () => api.get<Plan[]>("/plans") });
  const save = usePatch(client.id);
  const str = (value: number | null) => (value === null ? "" : String(value));
  const [form, setForm] = useState({
    plan_key: plan.key,
    custom_price_per_vehicle: str(subscription.custom_price_per_vehicle),
    billable_vehicles: String(subscription.billable_vehicles),
    max_vehicles_override: str(client.max_vehicles_override),
    max_riders_override: str(client.max_riders_override),
    max_staff_override: str(client.max_staff_override),
    trial_ends_on: client.trial_ends_on ?? "",
  });
  const choices: Omit<Plan, "features" | "client_count">[] = plans.data ?? [plan];
  const chosen = choices.find((x) => x.key === form.plan_key) ?? plan;
  const unit = numberOrNull(form.custom_price_per_vehicle) ?? chosen.price_per_vehicle;
  const count = Number(form.billable_vehicles || 0);
  const left = trialDaysLeft({ ...client, trial_ends_on: form.trial_ends_on || null });

  const number = (key: keyof typeof form, label: string, hint: string, min = 1, step = "1") => (
    <Field label={label} hint={hint} error={save.fields[key]}>
      {(p) => <input {...p} className="field" type="number" min={min} step={step} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />}
    </Field>
  );

  /** More days count from the last day, or from today once that has passed. */
  const extend = (days: number) => {
    const from = form.trial_ends_on > dateInDays(0) ? form.trial_ends_on : dateInDays(0);
    setForm({ ...form, trial_ends_on: dateInDays(days, from) });
  };

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate({
      plan_key: form.plan_key,
      custom_price_per_vehicle: numberOrNull(form.custom_price_per_vehicle),
      billable_vehicles: Number(form.billable_vehicles || 0),
      max_vehicles_override: numberOrNull(form.max_vehicles_override),
      max_riders_override: numberOrNull(form.max_riders_override),
      max_staff_override: numberOrNull(form.max_staff_override),
      ...(client.status === "trial" ? { trial_ends_on: form.trial_ends_on || null } : {}),
    });
  }

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="space-y-4">
        {client.status === "trial" && (
          <Panel
            title="Free trial"
            description={form.trial_ends_on ? `Last day ${day(form.trial_ends_on)}` : "No last day set"}
            action={<Button variant="soft" busy={save.isPending} onClick={() => save.mutate({ status: "active" })}>End trial and activate</Button>}
          >
            <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
              <p className="text-2xl font-semibold tracking-tight">
                {left === null ? "—" : left < 0 ? "Ended" : left === 0 ? "Ends today" : `${left} ${left === 1 ? "day" : "days"} left`}
              </p>
              <Field label="Trial ends on" className="w-48">
                {(p) => <input {...p} className="field" type="date" value={form.trial_ends_on} onChange={(e) => setForm({ ...form, trial_ends_on: e.target.value })} />}
              </Field>
              <div className="flex h-10 items-center gap-2">
                {[7, 14, 30].map((days) => (
                  <Button key={days} variant="soft" size="sm" onClick={() => extend(days)}>+{days} days</Button>
                ))}
              </div>
            </div>
          </Panel>
        )}

        <Panel title="Plan">
          <div className="grid gap-3 md:grid-cols-3" role="radiogroup" aria-label="Plan">
            {choices.map((option) => {
              const selected = option.key === form.plan_key;
              return (
                <button
                  key={option.key}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setForm({ ...form, plan_key: option.key })}
                  className={cn(
                    "rounded-lg border p-4 text-left transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    selected ? "border-primary ring-1 ring-primary" : "border-border hover:bg-secondary",
                  )}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold">{option.name}</span>
                    <span className={cn("grid h-5 w-5 place-items-center rounded-full border", selected ? "border-primary bg-primary text-primary-foreground" : "border-input")}>
                      {selected && <Check className="h-3 w-3" />}
                    </span>
                  </span>
                  <span className="mt-2 block text-lg font-semibold tracking-tight">
                    {money(option.price_per_vehicle)}
                    {option.price_per_vehicle !== null && <span className="text-xs font-normal text-muted-foreground"> / vehicle</span>}
                  </span>
                  <span className="mt-2 block space-y-0.5 text-xs text-muted-foreground">
                    <span className="block">Vehicles: {limit(option.max_vehicles)}</span>
                    <span className="block">Riders: {limit(option.max_riders)}</span>
                    <span className="block">Staff: {limit(option.max_staff)}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </Panel>

        <Panel title="Price and limits" description="Leave a box empty to use the plan's own value.">
          <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
            {number("billable_vehicles", "Billable vehicles", "Used for invoices.", 0)}
            {number("custom_price_per_vehicle", "Own price per vehicle (₹)", "Only for this client.", 0, "0.01")}
            <div className="rounded-lg bg-muted px-4 py-3 md:col-span-2 xl:col-span-1">
              <p className="text-xs text-muted-foreground">Monthly estimate, before tax</p>
              <p className="text-xl font-semibold tracking-tight">{unit === null ? "—" : money(unit * count)}</p>
              <p className="text-xs text-muted-foreground">{unit === null ? "No price is set." : `${count} × ${money(unit)}`}</p>
            </div>
            {number("max_vehicles_override", "Own vehicle limit", "Only for this client.")}
            {number("max_riders_override", "Own rider limit", "Only for this client.")}
            {number("max_staff_override", "Own staff limit", "Only for this client.")}
          </div>
        </Panel>

        <SaveBar save={save} />
      </form>

      <Panel title="Invoices" action={<NewInvoice detail={detail} />} flush>
        <InvoiceTable invoices={invoices} />
      </Panel>
    </div>
  );
}

function NewInvoice({ detail }: { detail: ClientDetail }) {
  const now = new Date();
  const iso = (d: Date) => new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())).toISOString().slice(0, 10);
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState(iso(new Date(now.getFullYear(), now.getMonth(), 1)));
  const [end, setEnd] = useState(iso(new Date(now.getFullYear(), now.getMonth() + 1, 0)));
  const [count, setCount] = useState(String(detail.subscription.billable_vehicles || ""));
  const create = useFormErrors(async () => {
    await api.post(`/clients/${detail.client.id}/invoices`, {
      period_start: start, period_end: end, vehicle_count: Number(count),
    });
    setOpen(false);
  }, { failed: "Could not create the invoice", saved: "Invoice created" });
  const unit = price(detail);

  return (
    <>
      <Button variant="soft" onClick={() => { create.reset(); setOpen(true); }}>New invoice</Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="New invoice" description="Amounts are before tax. Mark it paid once the money arrives.">
        <form onSubmit={(e) => { e.preventDefault(); create.mutate(undefined); }} className="space-y-4">
          {create.error && <Notice tone="danger">{create.error.message}</Notice>}
          <div className="grid grid-cols-2 gap-3">
            <Field label="From" error={create.fields.period_start}>
              {(p) => <input {...p} className="field" type="date" required value={start} onChange={(e) => setStart(e.target.value)} />}
            </Field>
            <Field label="To" error={create.fields.period_end}>
              {(p) => <input {...p} className="field" type="date" required min={start} value={end} onChange={(e) => setEnd(e.target.value)} />}
            </Field>
          </div>
          <Field label="Vehicles" error={create.fields.vehicle_count}>
            {(p) => <input {...p} className="field" type="number" required min={1} step={1} value={count} onChange={(e) => setCount(e.target.value)} />}
          </Field>
          <Notice>
            {unit === null
              ? "No price is set on the plan or this client, so an invoice cannot be created."
              : `${count || 0} × ${money(unit)} = ${money(Number(count || 0) * unit)}`}
          </Notice>
          <DialogFooter>
            <Button variant="soft" onClick={() => setOpen(false)}>Cancel</Button>
            <Button type="submit" busy={create.isPending} disabled={unit === null}>Create invoice</Button>
          </DialogFooter>
        </form>
      </Dialog>
    </>
  );
}
