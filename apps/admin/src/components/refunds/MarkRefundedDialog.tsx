import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { useDepositReturn } from "@/hooks/useRefunds";
import { ApiError } from "@/services/api/httpClient";
import type { ReturnMethod } from "@/services/api/refunds";
import { formatCurrency } from "@/lib/utils";
import { toastSuccess } from "@/lib/toastHelpers";
import type { Deposit } from "@/types";

const METHODS: { value: ReturnMethod; label: string }[] = [
  { value: "upi", label: "UPI" },
  { value: "cash", label: "Cash" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "card", label: "Card" },
];

/** Records how a collected deposit was handed back to the rider. */
export function MarkRefundedDialog({ deposit, onClose }: { deposit: Deposit; onClose: () => void }) {
  const [method, setMethod] = useState<ReturnMethod>("upi");
  const [amount, setAmount] = useState(String(deposit.refundable_amount));
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const record = useDepositReturn();

  const early = deposit.refund_eligibility !== "eligible";
  const value = Number(amount);
  const partial = value > 0 && value < deposit.refundable_amount;
  const noteNeeded = early || partial;

  const submit = () => {
    if (!(value > 0) || value > deposit.refundable_amount) {
      return setError(`Enter an amount up to ${formatCurrency(deposit.refundable_amount)}.`);
    }
    if (noteNeeded && note.trim().length < 3) return setError("Add a note saying why.");
    setError("");
    record.mutate(
      {
        deposit_id: deposit.id, method, amount: value,
        reference: reference.trim() || undefined, note: note.trim() || undefined,
      },
      {
        onSuccess: () => { toastSuccess("Deposit marked as refunded"); onClose(); },
        onError: (err) => setError(err instanceof ApiError ? err.message : "Could not record the refund."),
      },
    );
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Mark deposit refunded</DialogTitle>
          <DialogDescription>
            Use this after you have given {deposit.rider?.full_name ?? "the rider"} the money. It records the
            refund; it does not send any money.
          </DialogDescription>
        </DialogHeader>

        {early && (
          <p className="rounded-lg bg-warning/10 px-3 py-2 text-xs text-warning">
            This deposit is not due for refund yet. You can still return it early, with a note saying why.
          </p>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Paid back by</Label>
            <Select value={method} onValueChange={(v) => setMethod(v as ReturnMethod)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {METHODS.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="return-amount">Amount (₹)</Label>
            <Input id="return-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="return-ref">Reference number (optional)</Label>
            <Input id="return-ref" maxLength={60} value={reference} onChange={(e) => setReference(e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="return-note">{noteNeeded ? (partial ? "Why part is kept" : "Why early") : "Note (optional)"}</Label>
            <Textarea id="return-note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={record.isPending}>Mark refunded</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
