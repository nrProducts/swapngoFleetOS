// The console's shell (apps/admin/src/layouts): logo card and navigation
// panel on the left, page title and round actions on top, footer card below.
import { ReactNode, useState } from "react";
import { Link, NavLink, useLocation, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  BarChart3, Building2, ChevronsLeft, ChevronsRight, CreditCard, ExternalLink, LayoutGrid, Layers, LogOut, Menu, Plus,
  RotateCw, ScrollText, Settings, ToggleRight,
} from "lucide-react";
import logoIcon from "@/assets/logo-icon.png";
import logoWordmark from "@/assets/logo-wordmark.svg";
import { useAuth } from "@/lib/auth";
import { clientTab } from "@/pages/client/tabs";
import { cn } from "@/lib/format";
import { buttonClass } from "./ui";

const NAV = [
  { to: "/", label: "Dashboard", icon: LayoutGrid },
  { to: "/clients", label: "Clients", icon: Building2 },
  { to: "/plans", label: "Plans", icon: Layers },
  { to: "/features", label: "Features", icon: ToggleRight },
  { to: "/billing", label: "Billing", icon: CreditCard },
  { to: "/analytics", label: "Analytics", icon: BarChart3 },
  { to: "/audit", label: "Audit logs", icon: ScrollText },
];
const SETTINGS = { to: "/settings", label: "Settings", icon: Settings };

// No localhost fallback in a built app: the link is hidden until it is set.
const ADMIN_APP_URL: string =
  import.meta.env.VITE_ADMIN_APP_URL || (import.meta.env.DEV ? "http://localhost:5175" : "");

/** Title and subtitle per page. A client's own page is named after its open section. */
const HEADINGS: Record<string, [string, string?]> = {
  "/clients": ["Clients", "Rental operators on the platform."],
  "/clients/new": ["Add client", "Create a rental operator and invite their first administrator."],
  "/plans": ["Plans", "Price per vehicle, limits and included features. All can be changed here."],
  "/features": ["Features", "What can be included in a plan. Choose plan contents on the Plans screen."],
  "/billing": ["Billing", "What clients owe Swapngo. Create invoices from a client's Subscription tab."],
  "/analytics": ["Analytics", "Platform totals. No client's business data is read."],
  "/audit": ["Audit logs", "Every change made here. Entries cannot be edited or deleted."],
  "/settings": ["Settings", "Payment details and your account."],
};

const ROUND = "inline-flex h-9 w-9 items-center justify-center rounded-full bg-card shadow-card transition-smooth hover:shadow-md";

const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]!.toUpperCase()).join("") || "?";

function NavItem({ item, collapsed, onNavigate }: {
  item: (typeof NAV)[number]; collapsed?: boolean; onNavigate?: () => void;
}) {
  const { to, label, icon: Icon } = item;
  return (
    <NavLink
      to={to}
      end={to === "/"}
      onClick={onNavigate}
      title={collapsed ? label : undefined}
      aria-label={collapsed ? label : undefined}
      className={({ isActive }) =>
        cn(
          "flex items-center gap-3 rounded-xl text-sm font-medium transition-smooth",
          collapsed ? "mx-auto h-10 w-10 justify-center" : "px-3 py-2",
          isActive
            ? "bg-primary font-semibold text-primary-foreground shadow-[0_6px_16px_-6px_hsl(var(--primary)/0.65)]"
            : "text-sidebar-foreground/70 hover:bg-primary/10 hover:text-primary",
        )
      }
    >
      <span className={cn("flex shrink-0 items-center justify-center", !collapsed && "h-8 w-8")}>
        <Icon className="h-[1.0625rem] w-[1.0625rem]" strokeWidth={1.75} />
      </span>
      {!collapsed && <span className="truncate">{label}</span>}
    </NavLink>
  );
}

/** The admin app is a separate site with its own sign-in, so it opens in a new tab. */
function AdminAppLink({ collapsed }: { collapsed?: boolean }) {
  if (!ADMIN_APP_URL) return null;
  return (
    <a
      href={ADMIN_APP_URL}
      target="_blank"
      rel="noopener noreferrer"
      title={collapsed ? "Open admin app" : undefined}
      aria-label={collapsed ? "Open admin app" : undefined}
      className={cn(
        "flex items-center gap-3 rounded-xl text-sm font-medium text-sidebar-foreground/70 transition-smooth hover:bg-primary/10 hover:text-primary",
        collapsed ? "mx-auto h-10 w-10 justify-center" : "px-3 py-2",
      )}
    >
      <span className={cn("flex shrink-0 items-center justify-center", !collapsed && "h-8 w-8")}>
        <ExternalLink className="h-[1.0625rem] w-[1.0625rem]" strokeWidth={1.75} />
      </span>
      {!collapsed && <span className="truncate">Open admin app</span>}
    </a>
  );
}

function Sidebar({ collapsed, split, onToggleCollapsed, onNavigate }: {
  collapsed?: boolean; split?: boolean; onToggleCollapsed?: () => void; onNavigate?: () => void;
}) {
  const { me, signOut } = useAuth();
  const name = me?.full_name || me?.email || "Platform user";

  const logo = (
    <Link
      to="/"
      className={cn(
        "flex shrink-0 items-center justify-center px-4",
        split ? "h-[3.75rem] rounded-[1.75rem] bg-sidebar shadow-card" : "h-[4.5rem]",
        collapsed && "px-2",
      )}
    >
      {collapsed ? (
        <img src={logoIcon} alt="Swapngo" className="h-9 w-9" />
      ) : (
        <img src={logoWordmark} alt="Swapngo" className="h-7 w-auto" />
      )}
    </Link>
  );

  return (
    <div className={cn("flex h-full flex-col text-sidebar-foreground", split ? "gap-2" : "bg-sidebar")}>
      {split && logo}
      <div className={cn("flex min-h-0 flex-1 flex-col", split && "overflow-hidden rounded-[1.75rem] bg-sidebar shadow-card")}>
        {!split && logo}
        <nav className={cn("flex-1 space-y-1 overflow-y-auto px-3 pb-3", split && "pt-4")}>
          {NAV.map((item) => (
            <NavItem key={item.to} item={item} collapsed={collapsed} onNavigate={onNavigate} />
          ))}
        </nav>
        <div className={cn("shrink-0 space-y-1.5 border-t border-border px-3 pb-2 pt-3", collapsed && "px-2")}>
          <AdminAppLink collapsed={collapsed} />
          <NavItem item={SETTINGS} collapsed={collapsed} onNavigate={onNavigate} />
          {collapsed ? (
            <button
              type="button"
              onClick={() => void signOut()}
              aria-label="Sign out"
              title="Sign out"
              className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-muted text-muted-foreground transition-smooth hover:bg-destructive/10 hover:text-destructive"
            >
              <LogOut className="h-4 w-4" strokeWidth={1.75} />
            </button>
          ) : (
            <div className="flex items-center gap-2.5 rounded-2xl bg-muted/60 p-2">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                {initials(name)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[0.8125rem] font-semibold leading-tight">{name}</p>
                <p className="truncate text-[0.6875rem] text-muted-foreground">Super Admin</p>
              </div>
              <button
                type="button"
                onClick={() => void signOut()}
                aria-label="Sign out"
                title="Sign out"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-smooth hover:bg-destructive/10 hover:text-destructive"
              >
                <LogOut className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </div>
          )}
          {onToggleCollapsed && (
            <button
              type="button"
              onClick={onToggleCollapsed}
              aria-label={collapsed ? "Expand menu" : undefined}
              className="flex w-full items-center justify-center gap-2 rounded-xl py-2 text-xs text-sidebar-foreground/60 transition-smooth hover:bg-sidebar-foreground/5"
            >
              {collapsed ? <ChevronsRight className="h-4 w-4" /> : <ChevronsLeft className="h-4 w-4" />}
              {!collapsed && "Collapse"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const { me } = useAuth();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const queryClient = useQueryClient();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const firstName = me?.full_name?.trim().split(/\s+/)[0];
  const section = clientTab(params.get("tab"));
  const heading: [string, string?] | undefined =
    pathname === "/"
      ? [firstName ? `Hello, ${firstName}!` : "Dashboard", "The platform at a glance."]
      : (HEADINGS[pathname] ?? (pathname.startsWith("/clients/") ? [section.name, section.about] : undefined));

  async function refresh() {
    setRefreshing(true);
    try {
      await queryClient.refetchQueries({ type: "active" });
    } finally {
      setRefreshing(false);
    }
  }

  return (
    <div className="flex h-screen gap-4 overflow-hidden bg-background p-2 sm:p-3">
      <aside className={cn("hidden shrink-0 transition-all duration-200 md:block", collapsed ? "w-[4.5rem]" : "w-64")}>
        <Sidebar split collapsed={collapsed} onToggleCollapsed={() => setCollapsed(!collapsed)} />
      </aside>

      <DialogPrimitive.Root open={mobileOpen} onOpenChange={setMobileOpen}>
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-50 animate-fade-in bg-black/50" />
          <DialogPrimitive.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-50 w-64 overflow-hidden rounded-r-3xl bg-sidebar shadow-card">
            <DialogPrimitive.Title className="sr-only">Menu</DialogPrimitive.Title>
            <Sidebar onNavigate={() => setMobileOpen(false)} />
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      <div className="scrollbar-thin flex min-w-0 flex-1 flex-col overflow-hidden max-sm:overflow-y-auto sm:-mr-[6px]">
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-1 pb-2 pt-1 sm:mr-[6px] sm:min-h-[4.25rem] sm:px-0 sm:pt-0">
          <div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
            <button type="button" className={cn(ROUND, "md:hidden")} aria-label="Open navigation menu" onClick={() => setMobileOpen(true)}>
              <Menu className="h-4 w-4" />
            </button>
            {heading && (
              <div className="min-w-0">
                <h1 className="truncate text-lg font-semibold leading-tight tracking-tight sm:text-xl">{heading[0]}</h1>
                {heading[1] && <p className="mt-0.5 hidden truncate text-xs text-muted-foreground sm:block">{heading[1]}</p>}
              </div>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {pathname !== "/clients/new" && (
              <Link to="/clients/new" className={buttonClass("solid", "rounded-full shadow-card")}>
                <Plus className="h-4 w-4" /> Add client
              </Link>
            )}
            <button type="button" className={ROUND} onClick={() => void refresh()} disabled={refreshing} aria-label="Refresh this page" title="Refresh this page">
              <RotateCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
            </button>
            <Link to="/settings" className="grid h-9 w-9 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary shadow-card ring-2 ring-card" aria-label="Your account" title={me?.email}>
              {initials(me?.full_name || me?.email || "")}
            </Link>
          </div>
        </header>

        <main className="scrollbar-thin min-h-0 flex-1 overflow-y-auto pb-4 max-sm:flex-none max-sm:overflow-visible max-sm:pb-2 sm:[scrollbar-gutter:stable]">
          <div key={pathname} className="animate-fade-in">{children}</div>
        </main>

        <footer className="mt-3 sm:mr-[6px] flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-2xl bg-card px-4 py-3 shadow-card">
          <div className="flex items-center gap-2.5">
            <img src={logoIcon} alt="" className="h-7 w-7 rounded-lg" />
            <span className="text-xs text-muted-foreground">
              <span className="font-semibold text-foreground">Swapngo</span> · © {new Date().getFullYear()} All rights reserved.
            </span>
          </div>
          <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[0.6875rem] font-semibold text-primary">
            Super Admin · v0.1.0
          </span>
        </footer>
      </div>
    </div>
  );
}
