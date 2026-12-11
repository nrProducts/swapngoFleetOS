import { useState } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCreateRider } from "@/hooks/useUsers";
import { ApiError } from "@/services/api/httpClient";
import { toastSuccess, toastError } from "@/lib/toastHelpers";

const EMPTY = { full_name: "", phone: "", email: "" };

export function AddRiderDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const createRider = useCreateRider();

  const set = (key: keyof typeof EMPTY, value: string) => setForm((f) => ({ ...f, [key]: value }));

  const close = (next: boolean) => {
    if (!next) {
      setForm(EMPTY);
      setError(null);
    }
    onOpenChange(next);
  };

  const submit = () => {
    setError(null);
    if (!form.full_name.trim() || !form.email.trim()) {
      setError("Full name, mobile number and email are required.");
      return;
    }
    if (!/^[6-9]\d{9}$/.test(form.phone)) {
      setError("Enter the rider's 10-digit mobile number.");
      return;
    }
    createRider.mutate(
      { full_name: form.full_name.trim(), email: form.email.trim(), phone: `+91${form.phone}` },
      {
        onSuccess: () => {
          toastSuccess("Rider added", `${form.full_name.trim()} can now sign in to the rider app with this number.`);
          close(false);
        },
        onError: (err) => {
          const field = err instanceof ApiError ? Object.values(err.fields ?? {})[0] : undefined;
          setError(field ?? (err instanceof ApiError ? err.message : "Could not add the rider."));
          toastError(err, "Could not add rider");
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add rider</DialogTitle>
          <DialogDescription>
            Only numbers added here can sign in to the rider app. The rider signs in with a code sent to this number.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="rider-name">Full name</Label>
            <Input id="rider-name" value={form.full_name} onChange={(e) => set("full_name", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rider-phone">Mobile number</Label>
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">+91</span>
              <Input
                id="rider-phone"
                inputMode="numeric"
                maxLength={10}
                value={form.phone}
                onChange={(e) => set("phone", e.target.value.replace(/\D/g, ""))}
                placeholder="9876543210"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rider-email">Email</Label>
            <Input id="rider-email" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} />
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => close(false)}>Cancel</Button>
          <Button onClick={submit} disabled={createRider.isPending}>
            {createRider.isPending ? "Adding..." : "Add rider"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
