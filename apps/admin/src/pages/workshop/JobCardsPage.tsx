import { useState } from "react";
import { Plus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { DataTable, type DataTableColumn } from "@/components/common/DataTable";
import { FilterBar } from "@/components/common/FilterBar";
import { StatusBadge } from "@/components/common/StatusBadge";
import { useCreateJobCard, useJobCards, useJobCardStep, useMoveStock, useParts } from "@/hooks/useClientOps";
import { useVehicles } from "@/hooks/useVehicles";
import { useUsers } from "@/hooks/useUsers";
import { usePageSubtitle } from "@/hooks/usePageSubtitle";
import { useAuthStore } from "@/store/authStore";
import { hasAction } from "@/lib/permissions";
import { toastError, toastSuccess } from "@/lib/toastHelpers";
import { formatDate } from "@/lib/utils";
import { ApiError } from "@/services/api/httpClient";
import type { JobCard, JobStatus } from "@/services/api/clientOps";

const NONE = "none";
const rupees = (n: number) => `₹${Number(n).toLocaleString("en-IN")}`;
const message = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

function Picker({ label, value, onChange, options, empty }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { id: string; label: string }[];
  empty: string;
}) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{empty}</SelectItem>
          {options.map((o) => <SelectItem key={o.id} value={o.id}>{o.label}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

function NewJobCardDialog({ onClose }: { onClose: () => void }) {
  const [vehicle, setVehicle] = useState(NONE);
  const [rider, setRider] = useState(NONE);
  const [assignee, setAssignee] = useState(NONE);
  const [notes, setNotes] = useState("");
  const [labour, setLabour] = useState("");
  const [error, setError] = useState("");
  const vehicles = useVehicles({ page: 1, pageSize: 100 });
  const riders = useUsers({ role: "rider", page: 1, pageSize: 100 });
  const staff = useUsers({ staffOnly: true, page: 1, pageSize: 100 });
  const create = useCreateJobCard();
  const person = (u: { id: string; full_name: string }) => ({ id: u.id, label: u.full_name || "—" });
  const pick = (v: string) => (v === NONE ? null : v);

  const submit = () => {
    if (vehicle === NONE) return setError("Select a vehicle.");
    if (labour.trim() !== "" && !(Number(labour) >= 0)) return setError("Labour must be a number.");
    create.mutate(
      {
        vehicle_id: vehicle, rider_id: pick(rider), assigned_to: pick(assignee),
        notes: notes.trim() || null, labour_amount: Number(labour || 0),
      },
      {
        onSuccess: () => { toastSuccess("Job card opened"); onClose(); },
        onError: (err) => setError(message(err, "Could not open the job card.")),
      },
    );
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>New job card</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <Picker label="Vehicle" value={vehicle} onChange={setVehicle} empty="Select a vehicle"
            options={(vehicles.data?.data ?? []).map((v) => ({ id: v.id, label: `${v.registration_number} · ${v.model}` }))} />
          <Picker label="Rider (optional)" value={rider} onChange={setRider} empty="No rider"
            options={(riders.data?.data ?? []).map(person)} />
          <Picker label="Assign to (optional)" value={assignee} onChange={setAssignee} empty="Later"
            options={(staff.data?.data ?? []).map(person)} />
          <div className="space-y-1.5"><Label htmlFor="job-notes">What is wrong</Label>
            <Textarea id="job-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="job-labour">Labour charge (₹)</Label>
            <Input id="job-labour" inputMode="decimal" value={labour} onChange={(e) => setLabour(e.target.value)} /></div>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={create.isPending}>Open job card</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function JobCardDialog({ card, canEdit, onClose }: { card: JobCard; canEdit: boolean; onClose: () => void }) {
  const [part, setPart] = useState(NONE);
  const [quantity, setQuantity] = useState("1");
  const [bill, setBill] = useState(false);
  const [error, setError] = useState("");
  const parts = useParts(canEdit);
  const move = useMoveStock();
  const step = useJobCardStep();
  const open = card.status === "open" || card.status === "approved";

  const usePart = () => {
    const n = Number(quantity);
    if (part === NONE || !Number.isInteger(n) || n < 1) return setError("Select a part and a quantity.");
    setError("");
    move.mutate(
      { partId: part, move: { quantity: -n, job_card_id: card.id, vehicle_id: card.vehicle_id } },
      { onSuccess: () => setPart(NONE), onError: (err) => setError(message(err, "Could not use the part.")) },
    );
  };

  const run = (name: "approve" | "cancel" | "complete") => {
    setError("");
    step.mutate(
      { id: card.id, step: name, billRider: bill },
      {
        onSuccess: () => { toastSuccess("Job card updated"); onClose(); },
        onError: (err) => { setError(message(err, "Could not update the job card.")); toastError(err, "Could not update"); },
      },
    );
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Job card #{card.number} · {card.vehicle}</DialogTitle>
          <DialogDescription>
            {[card.rider_name && `Rider: ${card.rider_name}`, card.assignee_name && `Assigned: ${card.assignee_name}`]
              .filter(Boolean).join(" · ") || "No rider or assignee"}
          </DialogDescription>
        </DialogHeader>

        {card.notes && <p className="text-sm">{card.notes}</p>}
        <div className="space-y-1 rounded-lg border border-border p-3 text-sm">
          {card.parts.map((p, i) => (
            <div key={i} className="flex justify-between"><span>{p.name} × {p.quantity}</span><span>{rupees(p.quantity * p.unit_price)}</span></div>
          ))}
          <div className="flex justify-between"><span>Labour</span><span>{rupees(card.labour_amount)}</span></div>
          <div className="flex justify-between border-t border-border pt-1 font-semibold"><span>Total</span><span>{rupees(card.total)}</span></div>
        </div>

        {open && canEdit && (
          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <Picker label="Use a part" value={part} onChange={setPart} empty="Select a part"
                options={(parts.data ?? []).filter((p) => Number(p.stock) > 0).map((p) => ({ id: p.id, label: `${p.name} (${p.stock})` }))} />
            </div>
            <Input className="w-20" inputMode="numeric" value={quantity} onChange={(e) => setQuantity(e.target.value)} aria-label="Quantity" />
            <Button variant="outline" onClick={usePart} disabled={move.isPending}>Add</Button>
          </div>
        )}

        {card.status === "approved" && canEdit && card.rider_id && card.total > 0 && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={bill} onChange={(e) => setBill(e.target.checked)} />
            Bill {rupees(card.total)} to the rider
          </label>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}

        <DialogFooter>
          {open && canEdit && card.parts.length === 0 && (
            <Button variant="outline" onClick={() => run("cancel")} disabled={step.isPending}>Cancel card</Button>
          )}
          {card.status === "open" && canEdit && <Button onClick={() => run("approve")} disabled={step.isPending}>Approve</Button>}
          {card.status === "approved" && canEdit && <Button onClick={() => run("complete")} disabled={step.isPending}>Mark done</Button>}
          {!open && <Button variant="outline" onClick={onClose}>Close</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const STATUSES: { value: JobStatus | "all"; label: string }[] = [
  { value: "all", label: "All" },
  { value: "open", label: "Waiting for approval" },
  { value: "approved", label: "Approved" },
  { value: "completed", label: "Done" },
  { value: "cancelled", label: "Cancelled" },
];

export default function JobCardsPage() {
  const user = useAuthStore((s) => s.user);
  const canCreate = hasAction(user, "maintenance", "create");
  const canEdit = hasAction(user, "maintenance", "edit");
  const { data = [], isLoading, isError, refetch } = useJobCards();
  const [status, setStatus] = useState<JobStatus | "all">("all");
  const [creating, setCreating] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  // Looked up by id, so the dialog shows parts added a moment ago.
  const selected = data.find((c) => c.id === openId) ?? null;

  usePageSubtitle("Repairs: what is wrong, the parts used, approval and billing.");

  const columns: DataTableColumn<JobCard>[] = [
    { header: "Card", key: "number", render: (c) => <span className="font-medium">#{c.number}</span> },
    { header: "Vehicle", key: "vehicle", render: (c) => c.vehicle ?? "—" },
    { header: "Rider", key: "rider", hideOnMobile: true, render: (c) => c.rider_name ?? "—" },
    { header: "Assigned to", key: "assignee", hideOnMobile: true, render: (c) => c.assignee_name ?? "—" },
    { header: "Total", key: "total", render: (c) => rupees(c.total) },
    { header: "Status", key: "status", render: (c) => <StatusBadge status={c.status} /> },
    { header: "Opened", key: "created", hideOnMobile: true, render: (c) => formatDate(c.created_at) },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 animate-fade-in">
      <Card className="flex min-h-[20rem] flex-1 flex-col overflow-hidden">
        <FilterBar
          trailing={canCreate ? <Button onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> New job card</Button> : undefined}
          filters={
            <Select value={status} onValueChange={(v) => setStatus(v as JobStatus | "all")}>
              <SelectTrigger className="w-full sm:w-56"><SelectValue /></SelectTrigger>
              <SelectContent>{STATUSES.map((s) => <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>)}</SelectContent>
            </Select>
          }
        />
        <DataTable columns={columns} data={status === "all" ? data : data.filter((c) => c.status === status)}
          isLoading={isLoading} isError={isError} onRetry={() => refetch()} onRowClick={(c) => setOpenId(c.id)}
          emptyTitle="No job cards" fill />
      </Card>
      {creating && <NewJobCardDialog onClose={() => setCreating(false)} />}
      {selected && <JobCardDialog card={selected} canEdit={canEdit} onClose={() => setOpenId(null)} />}
    </div>
  );
}
