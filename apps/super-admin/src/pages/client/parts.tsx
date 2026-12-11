// Pieces shared by the tabs of one client's page.
import { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Button, Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { cn } from "@/lib/format";
import { useFormErrors } from "@/lib/useSave";
import type { ClientDetail } from "@/lib/types";

export const price = (d: ClientDetail) => d.subscription.custom_price_per_vehicle ?? d.plan.price_per_vehicle;

export function usePatch(id: string) {
  return useFormErrors((patch: Record<string, unknown>) => api.patch(`/clients/${id}`, patch), {
    failed: "Could not save the changes",
    saved: "Changes saved",
  });
}

export function SaveBar({ save, note }: { save: { isPending: boolean; error: Error | null }; note?: string }) {
  return (
    <div className="space-y-3">
      {save.error && <Notice tone="danger">{save.error.message}</Notice>}
      <div className="flex flex-wrap items-center justify-end gap-3">
        {note && <span className="text-xs text-muted-foreground">{note}</span>}
        <Button type="submit" busy={save.isPending}>Save changes</Button>
      </div>
    </div>
  );
}

export function Stat({ icon: Icon, label, value, hint }: {
  icon: LucideIcon; label: string; value: ReactNode; hint?: ReactNode;
}) {
  return (
    <div className="min-w-0 rounded-lg border border-border bg-card p-4 shadow-card">
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-xs font-medium text-muted-foreground">{label}</span>
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <Icon className="h-4 w-4" strokeWidth={1.75} />
        </span>
      </div>
      <p className="mt-1 truncate text-xl font-semibold tracking-tight">{value}</p>
      {hint && <p className="mt-0.5 truncate text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/** How much of a limit is used. No limit, or nothing counted, draws an empty bar. */
export function Meter({ label, used, max }: { label: string; used: number | null; max: number | null }) {
  const share = used !== null && max ? Math.min(100, (used / max) * 100) : 0;
  return (
    <div>
      <div className="mb-1.5 flex flex-wrap justify-between gap-x-3 text-sm">
        <span>{label}</span>
        <span className="font-semibold">
          {used === null ? "Not counted yet" : used.toLocaleString("en-IN")}
          <span className="font-normal text-muted-foreground">
            {max === null ? " · no limit" : ` of ${max.toLocaleString("en-IN")}`}
          </span>
        </span>
      </div>
      <div className="h-2 rounded-full bg-muted">
        <div
          className={cn("h-2 rounded-full", used !== null && max !== null && used > max ? "bg-destructive" : "bg-primary")}
          style={{ width: `${share}%` }}
        />
      </div>
    </div>
  );
}
