import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { useConfirmClaim, usePaymentClaims, useRejectClaim } from "@/hooks/useClientOps";
import { useAuthStore } from "@/store/authStore";
import { hasAction } from "@/lib/permissions";
import { toastError, toastSuccess } from "@/lib/toastHelpers";
import { formatDateTime, formatPhoneLocal } from "@/lib/utils";
import type { PaymentClaim } from "@/services/api/clientOps";

const METHOD_LABEL = { upi: "UPI", cash: "Cash at hub", card: "Card at hub" };

/** Riders who say they have paid, or will pay at the hub. Hidden when there are none. */
export function PaymentClaimsCard() {
  const user = useAuthStore((s) => s.user);
  const canDecide = hasAction(user, "payments", "refund");
  const { data: claims = [] } = usePaymentClaims();
  const confirm = useConfirmClaim();
  const reject = useRejectClaim();
  const [rejecting, setRejecting] = useState<PaymentClaim | null>(null);
  const [reason, setReason] = useState("");

  if (!claims.length) return null;

  return (
    <Card className="shrink-0">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Waiting for your confirmation ({claims.length})</CardTitle>
      </CardHeader>
      <CardContent className="max-h-64 space-y-2 overflow-y-auto">
        {claims.map((claim) => (
          <div key={claim.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-3 py-2">
            <div className="min-w-0">
              <p className="text-sm font-medium">
                {claim.rider_name ?? "Rider"} · ₹{Number(claim.amount).toLocaleString("en-IN")} · {METHOD_LABEL[claim.method]}
              </p>
              <p className="text-xs text-muted-foreground">
                {[formatPhoneLocal(claim.rider_phone), claim.invoice_number, claim.reference && `Ref ${claim.reference}`,
                  formatDateTime(claim.created_at)].filter(Boolean).join(" · ")}
              </p>
            </div>
            {canDecide && (
              <div className="flex gap-2">
                <Button
                  size="sm"
                  disabled={confirm.isPending}
                  onClick={() =>
                    confirm.mutate(claim.id, {
                      onSuccess: () => toastSuccess("Payment recorded"),
                      onError: (err) => toastError(err, "Could not confirm this payment"),
                    })
                  }
                >
                  I got the money
                </Button>
                <Button size="sm" variant="outline" onClick={() => { setRejecting(claim); setReason(""); }}>
                  Not received
                </Button>
              </div>
            )}
          </div>
        ))}
      </CardContent>

      <Dialog open={!!rejecting} onOpenChange={(open) => !open && setRejecting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Money not received</DialogTitle>
            <DialogDescription>The rider sees this reason and can try again.</DialogDescription>
          </DialogHeader>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setRejecting(null)}>Cancel</Button>
            <Button
              variant="destructive"
              disabled={reason.trim().length < 3 || reject.isPending}
              onClick={() =>
                rejecting && reject.mutate({ id: rejecting.id, reason: reason.trim() }, {
                  onSuccess: () => setRejecting(null),
                  onError: (err) => toastError(err, "Could not reject this payment"),
                })
              }
            >
              Reject
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
