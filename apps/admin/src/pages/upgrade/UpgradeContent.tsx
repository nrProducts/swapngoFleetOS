import { FormEvent, useState } from "react";
import { CircleAlert, Clock3 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CopyButton } from "@/components/common/CopyButton";
import { useSendUpgradePayment } from "@/hooks/useSubscription";
import { toastError, toastSuccess } from "@/lib/toastHelpers";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { ApiError } from "@/services/api/httpClient";
import type { Subscription } from "@/services/api/subscription";

const RECEIPT_LIMIT = 5 * 1024 * 1024;

/** One line saying where the company stands. */
export function standing(sub: Subscription) {
  if (sub.days_left === null) return `You are on the ${sub.plan_name ?? "paid"} plan.`;
  const until = formatDate(sub.trial_ends_on!);
  if (sub.days_left < 0) return `Your free trial ended on ${until}.`;
  if (sub.days_left === 0) return "Your free trial ends today.";
  return `Your free trial ends on ${until} (${sub.days_left} ${sub.days_left === 1 ? "day" : "days"} left).`;
}

/** Choose a plan, pay by UPI, send the proof. For the company's administrator. */
export function UpgradeContent({ sub }: { sub: Subscription }) {
  const request = sub.request;

  if (request?.status === "pending") {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Clock3 className="h-4 w-4 text-primary" /> Payment sent for approval</CardTitle>
          <CardDescription>
            Swapngo checks that the money arrived. {sub.blocked ? "Your app opens again as soon as it is approved." : "Your plan changes once it is approved."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-1 text-sm">
          <p><span className="text-muted-foreground">Plan:</span> {request.plan_name}, {request.vehicle_count} vehicles</p>
          <p><span className="text-muted-foreground">Amount:</span> {formatCurrency(request.amount)}</p>
          {request.reference && <p><span className="text-muted-foreground">Reference:</span> {request.reference}</p>}
          <p><span className="text-muted-foreground">Sent:</span> {formatDate(request.created_at)}</p>
        </CardContent>
      </Card>
    );
  }

  return <PaymentForm sub={sub} />;
}

function PaymentForm({ sub }: { sub: Subscription }) {
  const plans = sub.plans ?? [];
  const pay = sub.payment;
  const [planKey, setPlanKey] = useState(sub.plan_key ?? plans[0]?.key ?? "");
  const [vehicles, setVehicles] = useState(String(sub.vehicle_count || 1));
  // Empty follows the price of the chosen plan.
  const [paid, setPaid] = useState("");
  const [reference, setReference] = useState("");
  const [receipt, setReceipt] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const send = useSendUpgradePayment();

  const plan = plans.find((p) => p.key === planKey);
  const count = Number(vehicles);
  const due = plan?.price_per_vehicle != null && count > 0 ? plan.price_per_vehicle * count : null;
  const amount = paid === "" ? (due === null ? "" : String(due)) : paid;
  const canPay = !!pay && (!!pay.upi_id || !!pay.qr_url);
  const upiLink = pay?.upi_id
    ? `upi://pay?${new URLSearchParams({
        pa: pay.upi_id,
        pn: pay.payee_name || "Swapngo",
        cu: "INR",
        ...(Number(amount) > 0 ? { am: Number(amount).toFixed(2) } : {}),
      })}`
    : null;

  function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!plan) return setError("Choose a plan.");
    if (!Number.isInteger(count) || count < 1) return setError("Enter how many vehicles.");
    if (!(Number(amount) > 0)) return setError("Enter the amount you paid.");
    if (!reference.trim() && !receipt) return setError("Enter the UPI reference number or attach the receipt.");
    if (receipt && receipt.size > RECEIPT_LIMIT) return setError("The receipt image must be 5 MB or smaller.");
    send.mutate(
      { plan_key: planKey, vehicle_count: count, amount: Number(amount), reference: reference.trim(), receipt },
      {
        onSuccess: () => toastSuccess("Payment details sent"),
        onError: (err) => {
          const field = err instanceof ApiError ? Object.values(err.fields ?? {})[0] : undefined;
          setError(field ?? (err instanceof ApiError ? err.message : "Could not send the payment details."));
          toastError(err, "Could not send the payment details");
        },
      },
    );
  }

  return (
    <div className="space-y-4">
      {sub.request?.status === "rejected" && (
        <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <p>Your last payment was not approved: {sub.request.reject_reason}</p>
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle>1. Choose your plan</CardTitle>
          <CardDescription>Prices are per vehicle for one month.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <fieldset className="grid gap-3 sm:grid-cols-3">
            <legend className="sr-only">Plan</legend>
            {plans.map((p) => (
              <label
                key={p.key}
                className={cn(
                  "cursor-pointer rounded-lg border p-4 text-sm shadow-sm transition-smooth focus-within:ring-2 focus-within:ring-ring",
                  planKey === p.key ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-secondary",
                )}
              >
                <input type="radio" name="plan" className="sr-only" checked={planKey === p.key} onChange={() => { setPlanKey(p.key); setPaid(""); }} />
                <span className="block font-semibold">{p.name}</span>
                <span className="mt-1 block text-lg font-bold">
                  {p.price_per_vehicle === null ? "Ask Swapngo" : formatCurrency(p.price_per_vehicle)}
                </span>
                <span className="mt-1 block text-xs opacity-80">
                  {p.max_vehicles === null ? "Unlimited vehicles" : `Up to ${p.max_vehicles} vehicles`}
                </span>
                {p.description && <span className="mt-1 block text-xs opacity-80">{p.description}</span>}
              </label>
            ))}
          </fieldset>
          <div className="flex flex-wrap items-end gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="upgrade-vehicles">Number of vehicles</Label>
              <Input id="upgrade-vehicles" type="number" min={1} step={1} className="w-40" value={vehicles}
                onChange={(e) => { setVehicles(e.target.value); setPaid(""); }} />
            </div>
            {due !== null && (
              <p className="pb-2 text-sm">To pay for one month: <span className="font-semibold">{formatCurrency(due)}</span></p>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>2. Pay by UPI</CardTitle>
          <CardDescription>Scan the code with any UPI app, or pay to the UPI ID.</CardDescription>
        </CardHeader>
        <CardContent>
          {canPay ? (
            <div className="flex flex-wrap items-start gap-5">
              {pay.qr_url && (
                <div className="grid h-48 w-48 shrink-0 place-items-center rounded-lg border border-border bg-white p-2">
                  <img src={pay.qr_url} alt="QR code to pay Swapngo" className="h-full w-full object-contain" />
                </div>
              )}
              <div className="space-y-2 text-sm">
                {pay.upi_id && (
                  <p className="flex items-center gap-1.5">
                    <span className="text-muted-foreground">UPI ID:</span>
                    <span className="font-semibold">{pay.upi_id}</span>
                    <CopyButton value={pay.upi_id} label="UPI ID" />
                  </p>
                )}
                {pay.payee_name && <p><span className="text-muted-foreground">Name:</span> {pay.payee_name}</p>}
                {pay.note && <p className="max-w-sm text-muted-foreground">{pay.note}</p>}
                {upiLink && (
                  <Button asChild variant="outline" size="sm" className="sm:hidden">
                    <a href={upiLink}>Open my UPI app</a>
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Payment details are not set up yet. Please contact Swapngo.</p>
          )}
        </CardContent>
      </Card>

      {canPay && (
        <Card>
          <CardHeader>
            <CardTitle>3. Send your payment receipt</CardTitle>
            <CardDescription>Give the reference number, the screenshot, or both.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} className="max-w-xl space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="upgrade-amount">Amount you paid (₹)</Label>
                  <Input id="upgrade-amount" type="number" min={1} step="0.01" value={amount} onChange={(e) => setPaid(e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="upgrade-reference">UPI reference number (UTR)</Label>
                  <Input id="upgrade-reference" maxLength={60} value={reference} onChange={(e) => setReference(e.target.value)} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="upgrade-receipt">Receipt screenshot</Label>
                <Input id="upgrade-receipt" type="file" accept="image/png,image/jpeg,image/webp" className="py-2"
                  onChange={(e) => setReceipt(e.target.files?.[0] ?? null)} />
              </div>
              {error && (
                <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</div>
              )}
              <Button type="submit" disabled={send.isPending}>{send.isPending ? "Sending..." : "I have paid, continue"}</Button>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
