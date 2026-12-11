import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { usePaymentSettings, useSavePaymentSettings } from "@/hooks/useClientOps";
import { ApiError } from "@/services/api/httpClient";
import { toastError, toastSuccess } from "@/lib/toastHelpers";
import type { PaymentSettings } from "@/services/api/clientOps";

const METHODS = [
  { key: "razorpay", label: "Razorpay (online)", hint: "Cards, UPI and netbanking in the app, confirmed automatically." },
  { key: "upi", label: "UPI to your own ID", hint: "The rider pays your UPI ID, then you confirm it under Payments." },
  { key: "cash", label: "Cash at the hub", hint: "The rider chooses to pay at the hub; you confirm when you receive it." },
  { key: "card", label: "Card at the hub", hint: "Your card machine; you confirm when it goes through." },
] as const;

export default function PaymentMethodsSection() {
  const { data } = usePaymentSettings();
  const save = useSavePaymentSettings();
  const [form, setForm] = useState<PaymentSettings | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (data) setForm(data);
  }, [data]);

  if (!form) return <p className="text-sm text-muted-foreground">Loading…</p>;

  const submit = () => {
    setError(null);
    save.mutate(form, {
      onSuccess: () => toastSuccess("Payment methods saved"),
      onError: (err) => {
        const field = err instanceof ApiError ? Object.values(err.fields ?? {})[0] : undefined;
        setError(field ?? (err instanceof ApiError ? err.message : "Could not save."));
        toastError(err, "Could not save payment methods");
      },
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Payment methods</CardTitle>
        <CardDescription>What your riders can choose when they pay.</CardDescription>
      </CardHeader>
      <CardContent className="max-w-xl space-y-4">
        {METHODS.map(({ key, label, hint }) => (
          <label key={key} className="flex items-start gap-3">
            <Switch checked={form[key]} onCheckedChange={(v) => setForm({ ...form, [key]: v })} />
            <span>
              <span className="block text-sm font-medium">{label}</span>
              <span className="block text-xs text-muted-foreground">{hint}</span>
            </span>
          </label>
        ))}

        {form.upi && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="upi-id">UPI ID</Label>
              <Input id="upi-id" value={form.upi_id ?? ""} placeholder="name@bank"
                onChange={(e) => setForm({ ...form, upi_id: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="upi-name">Name riders see</Label>
              <Input id="upi-name" value={form.upi_payee_name ?? ""}
                onChange={(e) => setForm({ ...form, upi_payee_name: e.target.value })} />
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </div>
        )}
        <Button onClick={submit} disabled={save.isPending}>{save.isPending ? "Saving..." : "Save"}</Button>
      </CardContent>
    </Card>
  );
}
