import { useState } from "react";
import { Link } from "react-router-dom";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Badge, Button, Dialog, DialogFooter, Empty, Field, Loaded, Notice, Pagination, Panel, Table } from "./ui";
import { api } from "@/lib/api";
import { day, money } from "@/lib/format";
import { useFormErrors } from "@/lib/useSave";
import type { Page, UpgradeRequest } from "@/lib/types";

/** Payments clients say they have made. Access returns only on approval. */
export function UpgradePayments() {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ["upgrades", page],
    queryFn: () => api.get<Page<UpgradeRequest>>("/upgrades", { page }),
    placeholderData: keepPreviousData,
    // A client may pay while this tab is open.
    refetchOnWindowFocus: true,
  });
  const [approving, setApproving] = useState<UpgradeRequest | null>(null);
  const [rejecting, setRejecting] = useState<UpgradeRequest | null>(null);
  const [reason, setReason] = useState("");
  const decide = useFormErrors(async (approve: boolean) => {
    const target = approve ? approving : rejecting;
    await api.post(`/upgrades/${target!.id}/decision`, { approve, reason: approve ? null : reason });
    setApproving(null);
    setRejecting(null);
  }, { failed: "Could not save the decision", saved: "Decision saved" });

  return (
    <Panel title="Upgrade payments" flush>
      <Loaded query={query} bare>
        {(data) =>
          data.data.length === 0 ? (
            <Empty title="No payments yet">When a client sends a payment from their admin app, it appears here.</Empty>
          ) : (
            <>
              <Table head={["Client", "Plan", "Paid", "Proof", "Sent", "Status", ""]}>
                {data.data.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link className="font-medium hover:underline" to={`/clients/${r.tenant_id}?tab=Subscription`}>{r.client_name}</Link>
                      <span className="block text-xs text-muted-foreground">{r.submitted_by_email}</span>
                    </td>
                    <td>{r.plan_name}<span className="block text-xs text-muted-foreground">{r.vehicle_count} vehicles</span></td>
                    <td className="font-medium">
                      {money(r.amount)}
                      {r.expected_amount !== null && Number(r.expected_amount) !== Number(r.amount) && (
                        <span className="block text-xs font-medium text-destructive">Plan costs {money(r.expected_amount)}</span>
                      )}
                    </td>
                    <td>
                      {r.reference}
                      {r.receipt_url && (
                        <a className="block text-xs font-medium underline" href={r.receipt_url} target="_blank" rel="noreferrer">View receipt</a>
                      )}
                    </td>
                    <td>{day(r.created_at)}</td>
                    <td>
                      <Badge value={r.status} />
                      {r.reject_reason && <span className="block text-xs text-muted-foreground">{r.reject_reason}</span>}
                    </td>
                    <td className="text-right">
                      {r.status === "pending" && (
                        <div className="flex justify-end gap-1">
                          <Button size="sm" onClick={() => { decide.reset(); setApproving(r); }}>Approve</Button>
                          <Button variant="ghost" size="sm" onClick={() => { decide.reset(); setReason(""); setRejecting(r); }}>Reject</Button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </Table>
              <Pagination page={data.pagination} onChange={setPage} />
            </>
          )
        }
      </Loaded>

      <Dialog
        open={!!approving}
        onClose={() => setApproving(null)}
        title={`Approve ${money(approving?.amount)} from ${approving?.client_name}?`}
        description="Check first that the money has reached your account. The client becomes active on this plan."
      >
        {decide.error && <Notice tone="danger">{decide.error.message}</Notice>}
        <DialogFooter>
          <Button variant="soft" onClick={() => setApproving(null)}>Cancel</Button>
          <Button busy={decide.isPending} onClick={() => decide.mutate(true)}>Approve</Button>
        </DialogFooter>
      </Dialog>

      <Dialog open={!!rejecting} onClose={() => setRejecting(null)} title={`Reject this payment?`} description="The client sees your reason and can send it again.">
        <form onSubmit={(e) => { e.preventDefault(); decide.mutate(false); }} className="space-y-4">
          {decide.error && <Notice tone="danger">{decide.error.message}</Notice>}
          <Field label="Reason" error={decide.fields.reason}>
            {(p) => <textarea {...p} className="field h-24" required maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />}
          </Field>
          <DialogFooter>
            <Button variant="soft" onClick={() => setRejecting(null)}>Cancel</Button>
            <Button type="submit" variant="destructive" busy={decide.isPending}>Reject</Button>
          </DialogFooter>
        </form>
      </Dialog>
    </Panel>
  );
}
