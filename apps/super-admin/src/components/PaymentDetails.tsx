import { FormEvent, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Upload } from "lucide-react";
import { Button, buttonClass, Field, Loaded, Notice, Panel } from "./ui";
import { api } from "@/lib/api";
import { cn } from "@/lib/format";
import { useFormErrors } from "@/lib/useSave";
import type { PaymentDetails as Details } from "@/lib/types";

/** Where clients send their money: shown on the upgrade page in their admin app. */
export function PaymentDetails() {
  const query = useQuery({ queryKey: ["payment-settings"], queryFn: () => api.get<Details>("/payment-settings") });
  return (
    <Panel title="How clients pay you">
      <Loaded query={query} bare>{(details) => <Form details={details} />}</Loaded>
    </Panel>
  );
}

function Form({ details }: { details: Details }) {
  const [form, setForm] = useState({
    upi_id: details.upi_id ?? "",
    payee_name: details.payee_name ?? "",
    note: details.note ?? "",
  });
  const save = useFormErrors(() => api.put("/payment-settings", form), {
    failed: "Could not save the payment details",
    saved: "Payment details saved",
  });
  const qr = useFormErrors(async (file: File | null) => {
    if (!file) return api.delete("/payment-settings/qr");
    const body = new FormData();
    body.set("file", file);
    return api.put("/payment-settings/qr", body);
  }, { failed: "Could not change the QR code", saved: "QR code updated" });

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate(undefined);
  }

  const input = (key: keyof typeof form, label: string, hint: string, maxLength: number) => (
    <Field label={label} hint={hint} error={save.fields[key]}>
      {(p) => <input {...p} className="field" maxLength={maxLength} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />}
    </Field>
  );

  return (
    <form onSubmit={submit} className="space-y-4">
      {!details.upi_id && !details.qr_url && (
        <Notice tone="danger">Add a UPI ID or a QR code. Until then clients cannot pay.</Notice>
      )}
      {input("upi_id", "UPI ID", "For example swapngo@okhdfcbank.", 100)}
      {input("payee_name", "Account name", "Shown so the client can check who they pay.", 80)}
      {input("note", "Note to clients", "Optional, for example when you approve payments.", 500)}
      <div className="flex flex-wrap items-start gap-4">
        <div className="grid h-40 w-40 shrink-0 place-items-center overflow-hidden rounded-lg border border-border bg-white">
          {details.qr_url ? (
            <img src={details.qr_url} alt="Current payment QR code" className="h-full w-full object-contain" />
          ) : (
            <span className="text-xs text-neutral-500">No QR code</span>
          )}
        </div>
        <div className="min-w-52 flex-1 space-y-2">
          <p className="text-sm font-medium">QR code image</p>
          <p className="text-xs text-muted-foreground">The one from your UPI app. PNG, JPEG or WebP, up to 1 MB.</p>
          <div className="flex flex-wrap gap-2">
            <label className={cn(buttonClass("soft", "cursor-pointer focus-within:ring-2 focus-within:ring-ring", "sm"), qr.isPending && "pointer-events-none opacity-50")}>
              <Upload className="h-3.5 w-3.5" /> {details.qr_url ? "Replace" : "Upload"}
              <input type="file" className="sr-only" accept="image/png,image/jpeg,image/webp" disabled={qr.isPending}
                onChange={(e) => { const file = e.target.files?.[0]; if (file) qr.mutate(file); e.target.value = ""; }} />
            </label>
            {details.qr_url && (
              <Button variant="soft" size="sm" busy={qr.isPending} onClick={() => qr.mutate(null)}>Remove QR code</Button>
            )}
          </div>
          {qr.error && <Notice tone="danger">{qr.error.message}</Notice>}
        </div>
      </div>
      {save.error && <Notice tone="danger">{save.error.message}</Notice>}
      <div className="flex justify-end">
        <Button type="submit" busy={save.isPending}>Save changes</Button>
      </div>
    </form>
  );
}
