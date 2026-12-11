import { FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { BrandColorPicker } from "@/components/BrandColorPicker";
import { FeaturePicker } from "@/components/FeaturePicker";
import { SignInDetails } from "@/components/SignInDetails";
import { Button, buttonClass, Field, Loaded, Notice, Panel } from "@/components/ui";
import { api, ApiError, uploadBranding } from "@/lib/api";
import { toastError, toastSuccess } from "@/lib/toast";
import { cn, dateInDays, day, limit, money, numberOrNull, slugify } from "@/lib/format";
import type { Feature, Plan } from "@/lib/types";

const STEPS = ["Business", "Branding", "Contact and GST", "Plan", "Features", "First admin", "Review"];

/** The step that shows each field, so a server error can send you back to it. */
const FIELD_STEP: Record<string, number> = {
  name: 0, slug: 0, legal_name: 0,
  primary_color: 1,
  contact_name: 2, contact_email: 2, contact_phone: 2, gstin: 2, address_line: 2, city: 2, state: 2, pincode: 2,
  plan_key: 3, status: 3, trial_ends_on: 3, billable_vehicles: 3, custom_price_per_vehicle: 3,
  admin_name: 5, admin_email: 5,
};

const initial = {
  name: "", slug: "", legal_name: "",
  primary_color: "#111111",
  contact_name: "", contact_email: "", contact_phone: "", gstin: "", address_line: "", city: "", state: "", pincode: "",
  plan_key: "", status: "trial", trial_days: "14", billable_vehicles: "", custom_price_per_vehicle: "",
  max_vehicles_override: "", max_riders_override: "", max_staff_override: "",
  admin_name: "", admin_email: "",
};
type Form = typeof initial;

const ACCOUNT_TYPES = [
  { value: "trial", name: "Trial", text: "Free for the number of days you give. After that they must upgrade to continue." },
  { value: "active", name: "Real use", text: "A paying client from the start, with no end date." },
];

export default function AddClient() {
  const plans = useQuery({ queryKey: ["plans"], queryFn: () => api.get<Plan[]>("/plans") });
  const features = useQuery({ queryKey: ["features"], queryFn: () => api.get<Feature[]>("/features") });

  return (
    <>
      <Loaded query={plans}>
        {(planList) => (
          <Loaded query={features}>{(featureList) => <Wizard plans={planList} features={featureList} />}</Loaded>
        )}
      </Loaded>
    </>
  );
}

function Wizard({ plans, features }: { plans: Plan[]; features: Feature[] }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<Form>(initial);
  const [slugEdited, setSlugEdited] = useState(false);
  const [choices, setChoices] = useState<Record<string, boolean>>({});
  const [logo, setLogo] = useState<File | null>(null);
  const [icon, setIcon] = useState<File | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ id: string; warnings: string[]; password: string | null } | null>(null);

  const plan = plans.find((p) => p.key === form.plan_key);
  const featureOn = (key: string) => choices[key] ?? plan?.features.includes(key) ?? false;
  const trialDays = Number(form.trial_days);
  const trialEndsOn = Number.isInteger(trialDays) && trialDays >= 1 && trialDays <= 365 ? dateInDays(trialDays) : null;

  const set = (key: keyof Form, value: string) => {
    setForm((current) => ({
      ...current,
      [key]: value,
      ...(key === "name" && !slugEdited ? { slug: slugify(value) } : {}),
    }));
    setErrors((current) => ({ ...current, [key]: "", ...(key === "name" ? { slug: "" } : {}) }));
  };

  const text = (key: keyof Form, label: string, props: React.InputHTMLAttributes<HTMLInputElement> & { hint?: string } = {}) => {
    const { hint, className, ...input } = props;
    return (
      <Field label={label} error={errors[key] || undefined} hint={hint} className={className}>
        {(p) => <input {...p} {...input} className="field" value={form[key]} onChange={(e) => set(key, e.target.value)} />}
      </Field>
    );
  };

  async function next(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (step === 3 && !form.plan_key) return setError("Choose a plan.");
    if (step === 0) {
      setBusy(true);
      try {
        const { available } = await api.get<{ available: boolean }>("/clients/slug-available", { slug: form.slug });
        if (!available) {
          setErrors({ slug: "Already taken." });
          setBusy(false);
          return;
        }
      } catch (err) {
        setBusy(false);
        return setError((err as Error).message);
      }
      setBusy(false);
    }
    if (step < STEPS.length - 1) setStep(step + 1);
    else await create();
  }

  async function create() {
    setBusy(true);
    try {
      const { trial_days: _, ...fields } = form;
      const created = await api.post<{ id: string; temporary_password: string | null }>("/clients", {
        ...fields,
        trial_ends_on: form.status === "trial" ? trialEndsOn : null,
        billable_vehicles: Number(form.billable_vehicles || 0),
        custom_price_per_vehicle: numberOrNull(form.custom_price_per_vehicle),
        max_vehicles_override: numberOrNull(form.max_vehicles_override),
        max_riders_override: numberOrNull(form.max_riders_override),
        max_staff_override: numberOrNull(form.max_staff_override),
        features: Object.fromEntries(features.filter((f) => !f.is_core).map((f) => [f.key, featureOn(f.key)])),
      });
      // The client exists now. A failed image must not look like a failed client.
      const warnings: string[] = [];
      for (const [kind, file] of [["logo", logo], ["icon", icon]] as const) {
        if (file) await uploadBranding(created.id, kind, file).catch((e: Error) => warnings.push(`The ${kind} was not uploaded: ${e.message}`));
      }
      void queryClient.invalidateQueries();
      toastSuccess("Client created", form.name);
      setResult({ id: created.id, warnings, password: created.temporary_password });
    } catch (err) {
      const fields = err instanceof ApiError ? err.fields : {};
      setErrors(fields);
      const steps = Object.keys(fields).map((f) => FIELD_STEP[f]).filter((s) => s !== undefined);
      if (steps.length) setStep(Math.min(...steps));
      setError((err as Error).message);
      toastError(err, "Could not create the client");
    }
    setBusy(false);
  }

  if (result) {
    return (
      <Panel className="mx-auto max-w-xl text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-primary text-primary-foreground"><Check /></span>
        <h2 className="mt-4 text-xl font-semibold">{form.name} was added</h2>
        <p className="mt-1 text-sm text-muted-foreground">Give {form.admin_name} these sign-in details.</p>
        <div className="mt-4 space-y-2">
          <SignInDetails email={form.admin_email} password={result.password} />
          {result.warnings.map((w) => <Notice key={w} tone="danger">{w}</Notice>)}
        </div>
        <div className="mt-6 flex justify-center gap-2">
          <Button variant="soft" onClick={() => navigate("/clients")}>All clients</Button>
          <Link to={`/clients/${result.id}`} className={buttonClass()}>Open client</Link>
        </div>
      </Panel>
    );
  }

  const review: [string, string][] = [
    ["Business name", form.name],
    ["Address on the platform", form.slug],
    ["Legal name", form.legal_name || "—"],
    ["GSTIN", form.gstin || "—"],
    ["Contact", [form.contact_name, form.contact_email, form.contact_phone].filter(Boolean).join(", ")],
    ["Postal address", [form.address_line, form.city, form.state, form.pincode].filter(Boolean).join(", ") || "—"],
    ["Brand colour", form.primary_color],
    ["Logo and icon", [logo?.name, icon?.name].filter(Boolean).join(", ") || "None"],
    ["Plan", `${plan?.name ?? ""}, ${money(numberOrNull(form.custom_price_per_vehicle) ?? plan?.price_per_vehicle)} per vehicle per month`],
    ["Account", form.status === "trial" ? `Trial for ${form.trial_days} days, until ${day(trialEndsOn)}` : "Real use"],
    ["Billable vehicles", form.billable_vehicles || "0"],
    ["Optional features", features.filter((f) => !f.is_core && f.is_available && featureOn(f.key)).map((f) => f.name).join(", ") || "None"],
    ["First administrator", `${form.admin_name}, ${form.admin_email}`],
  ];

  return (
    <Panel>
      <ol className="mb-6 flex flex-wrap gap-1 rounded-xl border border-border p-1" aria-label="Progress">
        {STEPS.map((label, index) => (
          <li key={label}>
            <button
              type="button"
              disabled={index > step}
              aria-current={index === step ? "step" : undefined}
              onClick={() => setStep(index)}
              className={cn("flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-smooth", index === step ? "bg-primary text-primary-foreground shadow-soft" : "hover:bg-secondary", index > step && "text-muted-foreground")}
            >
              <span className="grid h-5 w-5 place-items-center rounded-full bg-muted text-[0.6875rem] font-semibold text-foreground">
                {index < step ? <Check className="h-3.5 w-3.5" /> : index + 1}
              </span>
              {label}
            </button>
          </li>
        ))}
      </ol>

      <form onSubmit={next}>
        {error && <div className="mb-5"><Notice tone="danger">{error}</Notice></div>}

        {step === 0 && (
          <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
            {text("name", "Business name", { required: true, maxLength: 120, autoFocus: true })}
            <Field label="Platform address (slug)" error={errors.slug || undefined} hint="Used in their sign-in link. It cannot be changed later.">
              {(p) => (
                <input {...p} className="field" required pattern="[a-z0-9][a-z0-9\-]{1,38}[a-z0-9]" value={form.slug}
                  onChange={(e) => { setSlugEdited(true); set("slug", e.target.value.toLowerCase()); }} />
              )}
            </Field>
            {text("legal_name", "Registered legal name", { maxLength: 200 })}
          </div>
        )}

        {step === 1 && (
          <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
            <Field label="Logo" hint="PNG, JPEG or WebP, up to 1 MB.">
              {(p) => <input {...p} className="field py-2.5" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setLogo(e.target.files?.[0] ?? null)} />}
            </Field>
            <Field label="Icon" hint="Square image.">
              {(p) => <input {...p} className="field py-2.5" type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => setIcon(e.target.files?.[0] ?? null)} />}
            </Field>
            <Field label="Primary colour" error={errors.primary_color || undefined} className="md:col-span-2 xl:col-span-3">
              {(p) => <BrandColorPicker {...p} value={form.primary_color} onChange={(hex) => set("primary_color", hex)} />}
            </Field>
            {logo && <p className="self-end text-muted-foreground">Logo selected: {logo.name}</p>}
          </div>
        )}

        {step === 2 && (
          <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
            {text("contact_name", "Contact person")}
            {text("contact_email", "Business email", { type: "email", required: true })}
            {text("contact_phone", "Phone", { type: "tel", maxLength: 20 })}
            {text("gstin", "GSTIN", { maxLength: 15, hint: "Leave empty if not registered." })}
            {text("address_line", "Address", { className: "md:col-span-2 xl:col-span-3" })}
            {text("city", "City")}
            {text("state", "State")}
            {text("pincode", "PIN code", { inputMode: "numeric" })}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-5">
            <fieldset className="grid gap-3 md:grid-cols-2">
              <legend className="mb-2 text-sm font-medium">Account type</legend>
              {ACCOUNT_TYPES.map((type) => (
                <label key={type.value} className={cn("cursor-pointer rounded-lg border p-4 text-sm shadow-sm transition-smooth focus-within:ring-2 focus-within:ring-ring", form.status === type.value ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-card-hover")}>
                  <input type="radio" name="account" className="sr-only" checked={form.status === type.value} onChange={() => set("status", type.value)} />
                  <span className="block font-semibold">{type.name}</span>
                  <span className="mt-1 block text-xs opacity-80">{type.text}</span>
                </label>
              ))}
            </fieldset>
            {form.status === "trial" && (
              <Field label="Trial days" className="max-w-xs" error={errors.trial_ends_on || undefined}
                hint={trialEndsOn ? `Last day: ${day(trialEndsOn)}.` : "Enter 1 to 365."}>
                {(p) => <input {...p} className="field" type="number" required min={1} max={365} step={1} value={form.trial_days} onChange={(e) => set("trial_days", e.target.value)} />}
              </Field>
            )}
            <fieldset className="grid gap-3 md:grid-cols-3">
              <legend className="sr-only">Plan</legend>
              {plans.map((p) => (
                <label key={p.key} className={cn("cursor-pointer rounded-lg border p-4 text-sm shadow-sm transition-smooth focus-within:ring-2 focus-within:ring-ring", form.plan_key === p.key ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-card-hover")}>
                  <input type="radio" name="plan" className="sr-only" checked={form.plan_key === p.key} onChange={() => { set("plan_key", p.key); setChoices({}); }} />
                  <span className="block text-sm font-semibold">{p.name}</span>
                  <span className="mt-2 block text-xl font-bold">{money(p.price_per_vehicle)}</span>
                  <span className="block text-xs opacity-70">per vehicle per month</span>
                  <span className="mt-3 block opacity-80">
                    Vehicles: {limit(p.max_vehicles)}<br />Riders: {limit(p.max_riders)}<br />Staff: {limit(p.max_staff)}
                  </span>
                </label>
              ))}
            </fieldset>
            <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
              {text("billable_vehicles", "Billable vehicles", { type: "number", min: 0, step: 1, hint: "Used for billing." })}
              {text("custom_price_per_vehicle", "Own price per vehicle (₹)", { type: "number", min: 0, step: "0.01", hint: "Empty uses the plan price." })}
              {text("max_vehicles_override", "Own vehicle limit", { type: "number", min: 1, step: 1, hint: "Empty uses the plan limit." })}
              {text("max_riders_override", "Own rider limit", { type: "number", min: 1, step: 1, hint: "Empty uses the plan limit." })}
              {text("max_staff_override", "Own staff limit", { type: "number", min: 1, step: 1, hint: "Empty uses the plan limit." })}
            </div>
          </div>
        )}

        {step === 4 && (
          <FeaturePicker
            features={features}
            enabled={featureOn}
            onChange={(key, on) => setChoices((c) => ({ ...c, [key]: on }))}
            note={(key) => (featureOn(key) === (plan?.features.includes(key) ?? false) ? "Same as the plan" : "Changed for this client")}
          />
        )}

        {step === 5 && (
          <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
            {text("admin_name", "Name", { required: true, maxLength: 120, autoFocus: true })}
            {text("admin_email", "Email", { type: "email", required: true, hint: "They sign in with a one-time password you give them." })}
          </div>
        )}

        {step === 6 && (
          <dl className="grid gap-2 xl:grid-cols-2">
            {review.map(([label, value]) => (
              <div key={label} className="flex flex-wrap justify-between gap-2 rounded-lg bg-muted px-4 py-3">
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="text-right font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        )}

        <div className="mt-6 flex justify-between gap-2 border-t border-border pt-4">
          {step === 0 ? (
            <Link to="/clients" className={buttonClass("soft")}>Cancel</Link>
          ) : (
            <Button variant="soft" onClick={() => { setStep(step - 1); setError(null); }}>Back</Button>
          )}
          <Button type="submit" busy={busy}>{step === STEPS.length - 1 ? "Create client" : "Continue"}</Button>
        </div>
      </form>
    </Panel>
  );
}
