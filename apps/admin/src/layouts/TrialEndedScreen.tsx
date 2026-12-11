import { LogOut, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useBrandLogos } from "@/hooks/useBrandLogos";
import { standing, UpgradeContent } from "@/pages/upgrade/UpgradeContent";
import type { Subscription } from "@/services/api/subscription";

/**
 * All an ended trial leaves: upgrade, or sign out. The server refuses every
 * other request too, so this is not the only thing holding the app shut.
 */
export function TrialEndedScreen({ sub, onCheck, checking }: {
  sub: Subscription;
  onCheck: () => void;
  checking: boolean;
}) {
  const { user, signOut } = useAuth();
  const { name, icon } = useBrandLogos();

  return (
    <div className="h-screen overflow-y-auto bg-background px-3 py-6 scrollbar-thin">
      <div className="mx-auto max-w-3xl space-y-4">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {icon && <img src={icon} alt="" className="h-9 w-9 rounded-lg object-contain" />}
            <span className="font-semibold">{name}</span>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={onCheck} disabled={checking}>
              <RotateCw className={checking ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"} /> Check again
            </Button>
            <Button variant="ghost" size="sm" onClick={signOut}>
              <LogOut className="h-3.5 w-3.5" /> Sign out
            </Button>
          </div>
        </header>

        <div>
          <h1 className="text-xl font-semibold tracking-tight">Please upgrade your plan to continue</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {standing(sub)} Your data is safe and comes back as it was once you upgrade.
          </p>
        </div>

        {user?.role === "admin" ? (
          <UpgradeContent sub={sub} />
        ) : (
          <p className="rounded-lg border border-border bg-card px-4 py-3 text-sm shadow-card">
            Ask your company's administrator to upgrade the plan.
          </p>
        )}
      </div>
    </div>
  );
}
