// The console's toast cards, top right.
import { CheckCircle2, X, XCircle } from "lucide-react";
import { cn } from "@/lib/format";
import { dismissToast, useToasts } from "@/lib/toast";

export function Toasts() {
  const toasts = useToasts();
  return (
    <div className="pointer-events-none fixed right-4 top-4 z-[100] flex flex-col gap-2.5">
      {toasts.map((toast) => {
        const failed = toast.tone === "error";
        const Icon = failed ? XCircle : CheckCircle2;
        return (
          <div
            key={toast.id}
            role={failed ? "alert" : "status"}
            className={cn(
              "pointer-events-auto w-80 max-w-[calc(100vw-2rem)] animate-fade-in rounded-2xl border border-l-4 bg-card p-3.5 shadow-card",
              failed ? "border-l-destructive" : "border-l-primary",
            )}
          >
            <div className="flex items-start gap-2.5">
              <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", failed ? "text-destructive" : "text-primary")} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{toast.title}</p>
                {toast.message && <p className="mt-0.5 text-xs text-muted-foreground">{toast.message}</p>}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="shrink-0 rounded-md p-0.5 text-muted-foreground transition-smooth hover:bg-card-hover hover:text-card-foreground"
                aria-label="Dismiss"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
