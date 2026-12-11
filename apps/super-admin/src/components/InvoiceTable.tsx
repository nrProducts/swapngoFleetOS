import { useState } from "react";
import { Link } from "react-router-dom";
import { Badge, Button, Dialog, DialogFooter, Empty, Field, Notice, Table } from "./ui";
import { api } from "@/lib/api";
import { day, money } from "@/lib/format";
import { useFormErrors } from "@/lib/useSave";
import type { Invoice } from "@/lib/types";

export function InvoiceTable({ invoices, showClient = false }: { invoices: Invoice[]; showClient?: boolean }) {
  const [paying, setPaying] = useState<Invoice | null>(null);
  const [voiding, setVoiding] = useState<Invoice | null>(null);
  const [reference, setReference] = useState("");
  const change = useFormErrors(async (status: "paid" | "void") => {
    const target = status === "paid" ? paying : voiding;
    await api.patch(`/invoices/${target!.id}`, { status, payment_reference: reference });
    setPaying(null);
    setVoiding(null);
  }, { failed: "Could not update the invoice", saved: "Invoice updated" });
  const open = (setter: (invoice: Invoice) => void, invoice: Invoice) => {
    change.reset();
    setReference("");
    setter(invoice);
  };

  if (invoices.length === 0) return <Empty title="No invoices yet" />;

  return (
    <>
      <Table head={["Invoice", ...(showClient ? ["Client"] : []), "Period", "Vehicles", "Amount", "Status", ""]}>
        {invoices.map((invoice) => (
          <tr key={invoice.id}>
            <td className="font-medium">{invoice.number}</td>
            {showClient && (
              <td><Link className="hover:underline" to={`/clients/${invoice.tenant_id}?tab=Subscription`}>{invoice.client_name}</Link></td>
            )}
            <td>{day(invoice.period_start)} – {day(invoice.period_end)}</td>
            <td>{invoice.vehicle_count} × {money(invoice.price_per_vehicle)}</td>
            <td className="font-medium">{money(invoice.amount)}</td>
            <td><Badge value={invoice.status} /></td>
            <td className="text-right">
              {invoice.status === "issued" && (
                <div className="flex justify-end gap-1">
                  <Button variant="soft" size="sm" onClick={() => open(setPaying, invoice)}>Mark paid</Button>
                  <Button variant="ghost" size="sm" onClick={() => open(setVoiding, invoice)}>Void</Button>
                </div>
              )}
              {invoice.status === "paid" && <span className="text-muted-foreground">{day(invoice.paid_on)} {invoice.payment_reference}</span>}
            </td>
          </tr>
        ))}
      </Table>

      <Dialog open={!!paying} onClose={() => setPaying(null)} title={`Mark ${paying?.number} paid`} description={`${money(paying?.amount)}. This cannot be undone.`}>
        <form onSubmit={(e) => { e.preventDefault(); change.mutate("paid"); }} className="space-y-4">
          {change.error && <Notice tone="danger">{change.error.message}</Notice>}
          <Field label="Payment reference" hint="Bank or gateway reference, if there is one.">
            {(p) => <input {...p} className="field" maxLength={120} value={reference} onChange={(e) => setReference(e.target.value)} />}
          </Field>
          <DialogFooter>
            <Button variant="soft" onClick={() => setPaying(null)}>Cancel</Button>
            <Button type="submit" disabled={change.isPending}>{change.isPending ? "Please wait..." : "Mark paid"}</Button>
          </DialogFooter>
        </form>
      </Dialog>

      <Dialog open={!!voiding} onClose={() => setVoiding(null)} title={`Void ${voiding?.number}?`} description="A voided invoice cannot be reopened. You can create a new one for the same period.">
        {change.error && <Notice tone="danger">{change.error.message}</Notice>}
        <DialogFooter>
          <Button variant="soft" onClick={() => setVoiding(null)}>Cancel</Button>
          <Button variant="destructive" disabled={change.isPending} onClick={() => change.mutate("void")}>
            {change.isPending ? "Please wait..." : "Void invoice"}
          </Button>
        </DialogFooter>
      </Dialog>
    </>
  );
}
