import { useEffect, useState } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { BatteryStationMapPicker } from "@/components/battery-stations/BatteryStationMapPicker";
import { useSaveHub } from "@/hooks/useFleetSetup";
import { ApiError } from "@/services/api/httpClient";
import { toastSuccess, toastError } from "@/lib/toastHelpers";
import type { Hub } from "@/services/api/fleetSetup";

const EMPTY = {
  name: "", code: "", address_line: "", city: "", postal_code: "",
  latitude: "", longitude: "", is_active: true,
};

const toForm = (hub: Hub): typeof EMPTY => ({
  name: hub.name,
  code: hub.code,
  address_line: hub.address_line ?? "",
  city: hub.city ?? "",
  postal_code: hub.postal_code ?? "",
  latitude: hub.latitude?.toString() ?? "",
  longitude: hub.longitude?.toString() ?? "",
  is_active: hub.is_active,
});

const inRange = (text: string, limit: number) =>
  text.trim() !== "" && Math.abs(Number(text)) <= limit;

export function HubFormDialog({
  open, onOpenChange, hub,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  hub: Hub | null;
}) {
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const save = useSaveHub();

  useEffect(() => {
    if (!open) return;
    setForm(hub ? toForm(hub) : EMPTY);
    setError(null);
  }, [open, hub]);

  const set = <K extends keyof typeof EMPTY>(key: K, value: (typeof EMPTY)[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const hasLocation = inRange(form.latitude, 90) && inRange(form.longitude, 180);

  const submit = () => {
    setError(null);
    if (!form.name.trim() || !form.code.trim()) {
      setError("Name and code are required.");
      return;
    }
    if (!hasLocation) {
      setError("Pick the hub on the map, or enter a valid latitude and longitude.");
      return;
    }
    save.mutate(
      {
        id: hub?.id,
        input: {
          name: form.name.trim(),
          code: form.code.trim().toUpperCase(),
          address_line: form.address_line.trim() || null,
          city: form.city.trim() || null,
          postal_code: form.postal_code.trim() || null,
          latitude: Number(form.latitude),
          longitude: Number(form.longitude),
          is_active: form.is_active,
        },
      },
      {
        onSuccess: () => {
          toastSuccess(hub ? "Hub updated" : "Hub added");
          onOpenChange(false);
        },
        onError: (err) => {
          const field = err instanceof ApiError ? Object.values(err.fields ?? {})[0] : undefined;
          setError(field ?? (err instanceof ApiError ? err.message : "Could not save the hub."));
          toastError(err, hub ? "Could not update hub" : "Could not add hub");
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{hub ? "Edit hub" : "Add hub"}</DialogTitle>
          <DialogDescription>A pickup point of your company. Your riders see active hubs in their app.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="hub-name">Name</Label>
            <Input id="hub-name" value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="Anna Nagar hub" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="hub-code">Code</Label>
            <Input id="hub-code" value={form.code} onChange={(e) => set("code", e.target.value.toUpperCase())} placeholder="CHN-01" />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="hub-address">Address <span className="text-muted-foreground">(optional)</span></Label>
            <Input id="hub-address" value={form.address_line} onChange={(e) => set("address_line", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="hub-city">City <span className="text-muted-foreground">(optional)</span></Label>
            <Input id="hub-city" value={form.city} onChange={(e) => set("city", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="hub-pincode">PIN code <span className="text-muted-foreground">(optional)</span></Label>
            <Input id="hub-pincode" value={form.postal_code} onChange={(e) => set("postal_code", e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <BatteryStationMapPicker
              heightClassName="h-52"
              value={hasLocation ? { latitude: Number(form.latitude), longitude: Number(form.longitude) } : null}
              onChange={(p) =>
                setForm((f) => ({ ...f, latitude: p.latitude.toFixed(6), longitude: p.longitude.toFixed(6) }))
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="hub-lat">Latitude</Label>
            <Input id="hub-lat" inputMode="decimal" value={form.latitude} onChange={(e) => set("latitude", e.target.value)} placeholder="13.082700" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="hub-lng">Longitude</Label>
            <Input id="hub-lng" inputMode="decimal" value={form.longitude} onChange={(e) => set("longitude", e.target.value)} placeholder="80.270700" />
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <Switch checked={form.is_active} onCheckedChange={(v) => set("is_active", v)} />
            Active (shown to riders)
          </label>
        </div>

        {error && (
          <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={submit} disabled={save.isPending}>
            {save.isPending ? "Saving..." : hub ? "Save" : "Add hub"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
