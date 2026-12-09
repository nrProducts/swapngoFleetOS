import { Outlet, useLocation } from "react-router-dom";
import { useState } from "react";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";
import { useBrandLogos } from "@/hooks/useBrandLogos";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { PageFade } from "@/components/motion/PageFade";
import { useUiStore } from "@/store/uiStore";
import { useAuthStore } from "@/store/authStore";
import { cn } from "@/lib/utils";
import { ShieldAlert } from "lucide-react";

/**
 * The admin shell: a soft grey canvas, the full labelled sidebar as a tall white
 * panel on the left (the logo above it sits on the grey, not on the white) (it collapses to icons with the button at its foot), and the
 * page header plus the page's own white cards to its right. Phones get the same
 * sidebar in a slide-over sheet, opened from the header.
 */
export function DashboardLayout() {
  const user = useAuthStore((s) => s.user);
  const { sidebarCollapsed, setSidebarCollapsed } = useUiStore();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const location = useLocation();
  const { icon: logoIcon } = useBrandLogos();

  if (!user) return null;

  return (
    <div className="flex h-screen gap-4 overflow-hidden bg-background p-3">
      {/* Desktop / tablet sidebar — a floating panel, not a flush edge-to-edge bar */}
      <aside
        className={cn(
          "hidden shrink-0 transition-all duration-200 md:block",
          sidebarCollapsed ? "w-[4.5rem]" : "w-64",
        )}
      >
        <Sidebar
          user={user}
          split
          collapsed={sidebarCollapsed}
          onToggleCollapsed={() => setSidebarCollapsed(!sidebarCollapsed)}
        />
      </aside>

      {/* Mobile sidebar in a sheet */}
      <Sheet open={mobileNavOpen} onOpenChange={setMobileNavOpen}>
        <SheetContent side="left" className="w-64 rounded-r-3xl p-0">
          <Sidebar user={user} onNavigate={() => setMobileNavOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <Header onOpenMobileNav={() => setMobileNavOpen(true)} />
        {user.privacyMasked && (
          <div
            role="status"
            className="mt-3 flex shrink-0 items-start gap-2.5 rounded-2xl border border-warning/40 bg-warning/10 px-4 py-2.5 text-xs text-foreground"
          >
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
            <p>
              <span className="font-semibold">Personal details are masked.</span>{" "}
              You are signed in with the demo account, so riders' phone numbers, emails, addresses, dates of birth and ID
              documents are hidden. Everything else is real sample data.
            </p>
          </div>
        )}
        {/* Only the page body scrolls; the footer below stays pinned to the bottom of the shell */}
        <main className="min-h-0 flex-1 overflow-y-auto scrollbar-thin pb-4">
          {/* h-full lets a page opt in to filling the viewport (grid scrolls inside, pagination pinned) */}
          {/* No max-width cap: a capped, centred body left a gutter on wide monitors, so the
              cards no longer lined up with the full-width header and footer above and below. */}
          <div className="h-full">
            <PageFade key={location.pathname}>
              <Outlet />
            </PageFade>
          </div>
        </main>
        <footer className="mt-3 flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl bg-card px-4 py-3 shadow-card">
          <div className="flex items-center gap-2.5">
            <img src={logoIcon} alt="" className="h-7 w-7 rounded-lg" />
            <span className="text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">Swapngo</span> · © {new Date().getFullYear()} All rights reserved.
            </span>
          </div>
          <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[0.6875rem] font-semibold text-primary">
            EV Fleet Admin · v1.0.0
          </span>
        </footer>
      </div>
    </div>
  );
}
