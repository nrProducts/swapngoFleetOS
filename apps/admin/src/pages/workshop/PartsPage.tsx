import { useState } from "react";
import { Plus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DataTable, type DataTableColumn } from "@/components/common/DataTable";
import { FilterBar } from "@/components/common/FilterBar";
import { SearchBar } from "@/components/common/SearchBar";
import { useMoveStock, useParts, useSavePart } from "@/hooks/useClientOps";
import { useFleetModels } from "@/hooks/useFleetSetup";
import { usePageSubtitle } from "@/hooks/usePageSubtitle";
import { useAuthStore } from "@/store/authStore";
import { hasAction } from "@/lib/permissions";
import { toastError, toastSuccess } from "@/lib/toastHelpers";
import { ApiError } from "@/services/api/httpClient";
import type { Part } from "@/services/api/clientOps";

const ANY_MODEL = "any";
const message = (err: unknown, fallback: string) => (err instanceof ApiError ? err.message : fallback);

function PartDialog({ part, onClose }: { part: Part | "new"; onClose: () => void }) {
  const existing = part === "new" ? null : part;
  const [name, setName] = useState(existing?.name ?? "");
  const [code, setCode] = useState(existing?.code ?? "");
  const [price, setPrice] = useState(existing ? String(existing.unit_price) : "");
  const [model, setModel] = useState(existing?.vehicle_model_id ?? ANY_MODEL);
  const [count, setCount] = useState("");
  const [error, setError] = useState("");
  const { data: models = [] } = useFleetModels();
  const save = useSavePart();

  const submit = () => {
    if (name.trim().length < 2) return setError("Enter the part's name.");
    if (price.trim() !== "" && !(Number(price) >= 0)) return setError("Price must be a number.");
    if (!existing && !(Number.isInteger(Number(count)) && Number(count) >= 0)) {
      return setError("Count must be a whole number.");
    }
    save.mutate(
      {
        id: existing?.id,
        input: {
          name: name.trim(), code: code.trim() || null, unit_price: Number(price || 0),
          vehicle_model_id: model === ANY_MODEL ? null : model, is_active: existing?.is_active ?? true,
          ...(existing ? {} : { quantity: Number(count) }),
        },
      },
      {
        onSuccess: () => { toastSuccess("Part saved"); onClose(); },
        onError: (err) => setError(message(err, "Could not save the part.")),
      },
    );
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{existing ? "Edit part" : "New part"}</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label htmlFor="part-name">Name</Label>
            <Input id="part-name" value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="part-code">Code (optional)</Label>
            <Input id="part-code" value={code} onChange={(e) => setCode(e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="part-price">Price (₹)</Label>
            <Input id="part-price" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></div>
          {!existing && (
            <div className="space-y-1.5"><Label htmlFor="part-count">Count in stock</Label>
              <Input id="part-count" inputMode="numeric" placeholder="0" value={count} onChange={(e) => setCount(e.target.value)} /></div>
          )}
          <div className={existing ? "space-y-1.5" : "space-y-1.5 sm:col-span-2"}><Label>Fits</Label>
            <Select value={model} onValueChange={setModel}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ANY_MODEL}>Any model</SelectItem>
                {models.map((m) => <SelectItem key={m.id} value={m.id}>{m.name}</SelectItem>)}
              </SelectContent>
            </Select></div>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={save.isPending}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AddStockDialog({ part, onClose }: { part: Part; onClose: () => void }) {
  const [quantity, setQuantity] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const move = useMoveStock();

  const submit = () => {
    const n = Number(quantity);
    if (!Number.isInteger(n) || n === 0) return setError("Enter a whole number. Use a minus sign to take stock out.");
    move.mutate(
      { partId: part.id, move: { quantity: n, note: note.trim() || null } },
      {
        onSuccess: () => { toastSuccess("Stock updated"); onClose(); },
        onError: (err) => setError(message(err, "Could not update the stock.")),
      },
    );
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>Stock · {part.name} ({part.stock} in hand)</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5"><Label htmlFor="stock-qty">Quantity to add</Label>
            <Input id="stock-qty" inputMode="numeric" value={quantity} onChange={(e) => setQuantity(e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="stock-note">Note (optional)</Label>
            <Input id="stock-note" value={note} onChange={(e) => setNote(e.target.value)} /></div>
        </div>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={move.isPending}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function PartsPage() {
  const user = useAuthStore((s) => s.user);
  const canCreate = hasAction(user, "maintenance", "create");
  const canEdit = hasAction(user, "maintenance", "edit");
  const { data = [], isLoading, isError, refetch } = useParts();
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Part | "new" | null>(null);
  const [stocking, setStocking] = useState<Part | null>(null);

  const value = data.reduce((sum, p) => sum + Number(p.stock) * Number(p.unit_price), 0);
  usePageSubtitle(`${data.length} parts · stock worth ₹${value.toLocaleString("en-IN")}`);

  const term = search.trim().toLowerCase();
  const rows = term ? data.filter((p) => [p.name, p.code].some((v) => v?.toLowerCase().includes(term))) : data;

  const columns: DataTableColumn<Part>[] = [
    { header: "Part", key: "name", render: (p) => (
      <div><p className="font-medium">{p.name}</p><p className="text-xs text-muted-foreground">{p.code}</p></div>
    ) },
    { header: "Fits", key: "model", hideOnMobile: true, render: (p) => p.model_name ?? "Any model" },
    { header: "Price", key: "price", render: (p) => `₹${Number(p.unit_price).toLocaleString("en-IN")}` },
    { header: "In stock", key: "stock", render: (p) => (
      <span className={Number(p.stock) === 0 ? "text-destructive" : undefined}>{p.stock}</span>
    ) },
    ...(canEdit ? [{ header: "Actions", key: "actions", render: (p: Part) => (
      <div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={() => setStocking(p)}>Stock</Button>
        <Button size="sm" variant="outline" onClick={() => setEditing(p)}>Edit</Button>
      </div>
    ) }] : []),
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 animate-fade-in">
      <Card className="flex min-h-[20rem] flex-1 flex-col overflow-hidden">
        <FilterBar
          trailing={canCreate ? <Button onClick={() => setEditing("new")}><Plus className="h-4 w-4" /> New part</Button> : undefined}
          search={<SearchBar value={search} onChange={setSearch} placeholder="Search parts…" className="w-full sm:max-w-xs" />}
        />
        <DataTable columns={columns} data={rows} isLoading={isLoading} isError={isError} onRetry={() => refetch()}
          emptyTitle={term ? "No parts match your search" : "No parts yet"} fill />
      </Card>
      {editing && <PartDialog part={editing} onClose={() => setEditing(null)} />}
      {stocking && <AddStockDialog part={stocking} onClose={() => setStocking(null)} />}
    </div>
  );
}
