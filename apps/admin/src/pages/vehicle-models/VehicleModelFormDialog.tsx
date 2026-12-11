import { useEffect, useState } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useSaveFleetModel } from "@/hooks/useFleetSetup";
import { ApiError } from "@/services/api/httpClient";
import { toastSuccess, toastError } from "@/lib/toastHelpers";
import type { FleetModel, VehicleCategory } from "@/services/api/fleetSetup";

const EMPTY = {
  name: "", category: "scooter" as VehicleCategory, tagline: "",
  battery_range_km: "", top_speed_kmph: "", charging_time_hours: "", is_active: true, license_required: true,
};

const toForm = (model: FleetModel): typeof EMPTY => ({
  name: model.name,
  category: model.category,
  tagline: model.tagline ?? "",
  battery_range_km: model.battery_range_km?.toString() ?? "",
  top_speed_kmph: model.top_speed_kmph?.toString() ?? "",
  charging_time_hours: model.charging_time_hours?.toString() ?? "",
  is_active: model.is_active,
  license_required: model.license_required,
});

const NUMBERS = [
  { key: "battery_range_km", label: "Range (km)" },
  { key: "top_speed_kmph", label: "Top speed (km/h)" },
  { key: "charging_time_hours", label: "Charging (hours)" },
] as const;

const optionalNumber = (text: string) => (text.trim() === "" ? null : Number(text));

export function VehicleModelFormDialog({
  open, onOpenChange, model,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  model: FleetModel | null;
}) {
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const save = useSaveFleetModel();

  useEffect(() => {
    if (!open) return;
    setForm(model ? toForm(model) : EMPTY);
    setPhoto(null);
    setError(null);
  }, [open, model]);

  const set = <K extends keyof typeof EMPTY>(key: K, value: (typeof EMPTY)[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const submit = () => {
    setError(null);
    if (!form.name.trim()) {
      setError("Model name is required.");
      return;
    }
    const bad = NUMBERS.find(({ key }) => form[key].trim() !== "" && !(Number(form[key]) >= 0));
    if (bad) {
      setError(`${bad.label} must be a number.`);
      return;
    }
    if (photo && photo.size > 1024 * 1024) {
      setError("Choose a photo under 1 MB.");
      return;
    }
    save.mutate(
      {
        id: model?.id,
        photo,
        input: {
          name: form.name.trim(),
          category: form.category,
          tagline: form.tagline.trim() || null,
          battery_range_km: optionalNumber(form.battery_range_km),
          top_speed_kmph: optionalNumber(form.top_speed_kmph),
          charging_time_hours: optionalNumber(form.charging_time_hours),
          is_active: form.is_active,
          license_required: form.license_required,
        },
      },
      {
        onSuccess: () => {
          toastSuccess(model ? "Model updated" : "Model added");
          onOpenChange(false);
        },
        onError: (err) => {
          setError(err instanceof ApiError ? err.message : "Could not save the model.");
          toastError(err, model ? "Could not update model" : "Could not add model");
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{model ? "Edit vehicle model" : "Add vehicle model"}</DialogTitle>
          <DialogDescription>Add the model once, then pick it for each vehicle in Add vehicle.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="model-name">Name</Label>
            <Input id="model-name" value={form.name} onChange={(e) => set("name", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Type</Label>
            <Select value={form.category} onValueChange={(v) => set("category", v as VehicleCategory)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="scooter">Scooter</SelectItem>
                <SelectItem value="bike">Bike</SelectItem>
                <SelectItem value="moped">Moped</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="model-tagline">Short description <span className="text-muted-foreground">(optional)</span></Label>
            <Input id="model-tagline" value={form.tagline} onChange={(e) => set("tagline", e.target.value)} />
          </div>
          {NUMBERS.map(({ key, label }) => (
            <div key={key} className="space-y-1.5">
              <Label htmlFor={key}>{label} <span className="text-muted-foreground">(optional)</span></Label>
              <Input id={key} inputMode="decimal" value={form[key]} onChange={(e) => set(key, e.target.value)} />
            </div>
          ))}
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="model-photo">Photo riders see <span className="text-muted-foreground">(optional, under 1 MB)</span></Label>
            <div className="flex items-center gap-3">
              {model?.photo_url && <img src={model.photo_url} alt="" className="h-12 w-16 rounded-md object-cover" />}
              <Input id="model-photo" type="file" accept="image/png,image/jpeg,image/webp"
                onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={form.license_required} onCheckedChange={(v) => set("license_required", v)} />
            Driving licence needed
          </label>
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <Switch checked={form.is_active} onCheckedChange={(v) => set("is_active", v)} />
            Active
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
            {save.isPending ? "Saving..." : model ? "Save" : "Add model"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
