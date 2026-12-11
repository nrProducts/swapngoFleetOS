import { useNavigate } from "react-router-dom";
import { Check, ChevronRight } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useFleetModels, useHubs } from "@/hooks/useFleetSetup";
import { usePaymentSettings } from "@/hooks/useClientOps";
import { useVehicles } from "@/hooks/useVehicles";
import { useUsers } from "@/hooks/useUsers";
import { cn } from "@/lib/utils";

/**
 * A new company's first steps: a small button in the top bar that opens them in
 * a popup. It goes away once they are all done. Admins only.
 */
export function SetupGuide() {
  const navigate = useNavigate();
  const hubs = useHubs();
  const models = useFleetModels();
  const vehicles = useVehicles({ page: 1, pageSize: 1 });
  const riders = useUsers({ role: "rider", page: 1, pageSize: 1 });
  const payments = usePaymentSettings();

  if (!hubs.data || !models.data || !vehicles.data || !riders.data || !payments.data) return null;

  const steps = [
    { label: "Add a hub", to: "/hubs", done: hubs.data.length > 0 },
    { label: "Add a vehicle model", to: "/vehicle-models", done: models.data.length > 0 },
    { label: "Add a vehicle", to: "/vehicles", done: vehicles.data.total > 0 },
    // Online payment is on from the start; UPI, cash or card counts as a choice made.
    { label: "Choose how you get paid", to: "/settings?tab=payments",
      done: payments.data.upi || payments.data.cash || payments.data.card },
    { label: "Add a rider and share the app", to: "/settings?tab=rider-app", done: riders.data.total > 0 },
  ];
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;
  const next = steps.find((s) => !s.done);
  const percent = (done / steps.length) * 100;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Setup: ${done} of ${steps.length} steps done`}
          className="flex h-9 items-center gap-2 rounded-full bg-card px-2.5 shadow-card outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {/* A ring that fills as the steps get done. pathLength makes the dash a percentage. */}
          <svg viewBox="0 0 20 20" className="h-4 w-4 -rotate-90" aria-hidden="true">
            <circle cx="10" cy="10" r="8" fill="none" strokeWidth="3" className="stroke-border" />
            <circle cx="10" cy="10" r="8" fill="none" strokeWidth="3" strokeLinecap="round"
              pathLength={100} strokeDasharray={`${percent} 100`} className="stroke-primary" />
          </svg>
          <span className="hidden text-xs font-semibold text-foreground sm:inline">Setup {done}/{steps.length}</span>
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="w-72 rounded-2xl p-2">
        <div className="px-2 pb-2 pt-1">
          <p className="text-sm font-semibold">Finish setting up</p>
          <p className="text-xs text-muted-foreground">
            {steps.length - done} of {steps.length} steps left
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-border">
            <div className="h-full rounded-full bg-brand-gradient" style={{ width: `${percent}%` }} />
          </div>
        </div>

        {steps.map((step, i) => (
          <DropdownMenuItem
            key={step.label}
            onClick={() => navigate(step.to)}
            className={cn("gap-2.5 rounded-xl py-2", step === next && "bg-secondary")}
          >
            <span
              className={cn(
                "grid h-5 w-5 shrink-0 place-items-center rounded-full text-[0.625rem] font-semibold",
                step.done ? "bg-brand-gradient text-primary-foreground" : "border border-border text-muted-foreground",
              )}
            >
              {step.done ? <Check className="h-3 w-3" aria-label="Done" /> : i + 1}
            </span>
            <span className={cn("flex-1 text-[0.8125rem]", step.done && "text-muted-foreground")}>{step.label}</span>
            {!step.done && <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
