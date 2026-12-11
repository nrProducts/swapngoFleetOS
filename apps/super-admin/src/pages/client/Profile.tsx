import { useState } from "react";
import { Field, Panel } from "@/components/ui";
import { SaveBar, usePatch } from "./parts";
import type { ClientDetail } from "@/lib/types";

const KEYS = [
  "name", "legal_name", "gstin", "contact_name", "contact_email", "contact_phone",
  "address_line", "city", "state", "pincode", "timezone",
] as const;
type Key = (typeof KEYS)[number];

export function Profile({ detail }: { detail: ClientDetail }) {
  const { client } = detail;
  const save = usePatch(client.id);
  const [form, setForm] = useState(() =>
    Object.fromEntries(KEYS.map((k) => [k, client[k] ?? ""])) as Record<Key, string>,
  );

  const input = (key: Key, label: string, { required = false, type = "text", className = "" } = {}) => (
    <Field label={label} error={save.fields[key]} className={className}>
      {(p) => <input {...p} className="field" type={type} required={required} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />}
    </Field>
  );

  return (
    <form onSubmit={(e) => { e.preventDefault(); save.mutate(form); }} className="space-y-4">
      <Panel title="Business" description="Names and tax details.">
        <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          {input("name", "Business name", { required: true })}
          {input("legal_name", "Registered legal name")}
          {input("gstin", "GSTIN")}
          {input("timezone", "Time zone", { required: true })}
          <Field label="Platform address (slug)" hint="Cannot be changed.">
            {(p) => <input {...p} className="field" disabled value={client.slug} />}
          </Field>
        </div>
      </Panel>
      <Panel title="Contact" description="Who to reach at this client.">
        <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          {input("contact_name", "Contact person")}
          {input("contact_email", "Business email", { required: true, type: "email" })}
          {input("contact_phone", "Phone", { type: "tel" })}
        </div>
      </Panel>
      <Panel title="Address">
        <div className="grid items-start gap-4 md:grid-cols-3">
          {input("address_line", "Address", { className: "md:col-span-3" })}
          {input("city", "City")}
          {input("state", "State")}
          {input("pincode", "PIN code")}
        </div>
      </Panel>
      <SaveBar save={save} />
    </form>
  );
}
