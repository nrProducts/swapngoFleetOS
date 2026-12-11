// The Super Admin's building blocks. Each follows its counterpart in
// apps/admin/src/components, so the two apps look and speak the same.
import { ButtonHTMLAttributes, FormEvent, ReactNode, useId, useState } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as SelectPrimitive from "@radix-ui/react-select";
import * as SwitchPrimitive from "@radix-ui/react-switch";
import { AlertTriangle, Check, ChevronDown, ChevronLeft, ChevronRight, Inbox, X } from "lucide-react";
import logoMark from "@/assets/logo-mark.svg";
import { cn } from "@/lib/format";
import type { ClientStatus, Page } from "@/lib/types";

// --- buttons -----------------------------------------------------------------

type Variant = "solid" | "soft" | "ghost" | "danger" | "destructive";
type Size = "default" | "sm" | "icon";

const VARIANT: Record<Variant, string> = {
  solid: "bg-primary text-primary-foreground shadow-soft hover:bg-primary-hover",
  soft: "border border-border bg-card shadow-sm hover:bg-secondary",
  ghost: "hover:bg-secondary",
  danger: "border border-border bg-card text-destructive shadow-sm hover:bg-destructive/10",
  destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90",
};
const SIZE: Record<Size, string> = { default: "h-10 px-4 py-2 text-sm", sm: "h-8 px-3 text-xs", icon: "h-9 w-9" };

export function buttonClass(variant: Variant = "solid", className?: string, size: Size = "default") {
  return cn(
    "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md font-medium transition-smooth focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
    VARIANT[variant],
    SIZE[size],
    className,
  );
}

export function Button({
  variant,
  size,
  className,
  busy,
  children,
  type = "button",
  disabled,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; busy?: boolean }) {
  return (
    <button type={type} className={buttonClass(variant, className, size)} disabled={disabled || busy} {...props}>
      {busy && <Spinner className="h-4 w-4" />}
      {children}
    </button>
  );
}

// --- surfaces ----------------------------------------------------------------

/** A white card. `flush` is for lists, whose filters, rows and pager reach the edges. */
export function Panel({ title, description, action, children, className, flush }: {
  title?: string; description?: string; action?: ReactNode; children: ReactNode; className?: string; flush?: boolean;
}) {
  return (
    <section className={cn("min-w-0 rounded-lg border border-border bg-card text-card-foreground shadow-card", className)}>
      {(title || action) && (
        <header className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
          <div>
            <h2 className="text-sm font-semibold">{title}</h2>
            {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
          </div>
          {action}
        </header>
      )}
      <div className={cn(flush ? (title || action) && "mt-3" : "p-5", !flush && (title || action) && "pt-4")}>{children}</div>
    </section>
  );
}

export function Dialog({ open, onClose, title, description, children }: {
  open: boolean; onClose: () => void; title: string; description?: string; children: ReactNode;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 animate-fade-in bg-black/50" />
        <DialogPrimitive.Content
          {...(description ? {} : { "aria-describedby": undefined })}
          className="fixed left-1/2 top-1/2 z-50 max-h-[90vh] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 animate-fade-in overflow-y-auto rounded-xl border border-border bg-card p-6 shadow-card"
        >
          <div className="mb-4 flex flex-col gap-1 pr-6">
            <DialogPrimitive.Title className="text-lg font-semibold">{title}</DialogPrimitive.Title>
            {description && (
              <DialogPrimitive.Description className="text-sm text-muted-foreground">{description}</DialogPrimitive.Description>
            )}
          </div>
          {children}
          <DialogPrimitive.Close className="absolute right-4 top-4 rounded-md opacity-70 hover:opacity-100" aria-label="Close">
            <X className="h-4 w-4" />
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export const DialogFooter = ({ children }: { children: ReactNode }) => (
  <div className="mt-6 flex justify-end gap-2">{children}</div>
);

// --- form controls -----------------------------------------------------------

/** The console's wording for what the browser would otherwise say in its own bubble. */
function invalidMessage(control: HTMLInputElement, label: string): string {
  const v = control.validity;
  if (v.valueMissing) return `${label} is required`;
  if (v.typeMismatch && control.type === "email") return "Enter a valid email address.";
  if (v.tooShort) return `Use at least ${control.minLength} characters.`;
  if (v.rangeUnderflow) return `Must be at least ${control.min}.`;
  if (v.rangeOverflow) return `Must be at most ${control.max}.`;
  return `Enter a valid ${label.toLowerCase()}.`;
}

type ControlProps = { id: string; "aria-invalid"?: boolean; "aria-describedby"?: string };

/** A labelled control, with its error underneath. The child receives the id and error wiring. */
export function Field({ label, error, hint, children, className }: {
  label: string;
  error?: string;
  hint?: string;
  className?: string;
  children: (props: ControlProps) => ReactNode;
}) {
  const id = useId();
  const noteId = `${id}-note`;
  const [invalid, setInvalid] = useState<string>();
  const shown = invalid ?? error;

  function onInvalid(event: FormEvent) {
    event.preventDefault();
    const control = event.target as HTMLInputElement;
    setInvalid(invalidMessage(control, label));
    // The browser no longer moves there itself, so go to the first one.
    if (control.form?.querySelector(":invalid") === control) control.focus();
  }

  return (
    <div className={cn("space-y-1.5", className)} onInvalidCapture={onInvalid} onInput={() => setInvalid(undefined)}>
      <label htmlFor={id} className="block text-sm font-medium leading-none">{label}</label>
      {children({ id, "aria-invalid": shown ? true : undefined, "aria-describedby": shown || hint ? noteId : undefined })}
      {(shown || hint) && (
        <p id={noteId} className={cn("text-xs", shown ? "font-medium text-destructive" : "text-muted-foreground")}>
          {shown ?? hint}
        </p>
      )}
    </div>
  );
}

// Radix does not allow an empty value on an item, so "" travels as this.
const NONE = "__none";

export function Select({ value, onChange, options, className, ...props }: {
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  className?: string;
  id?: string;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}) {
  return (
    <SelectPrimitive.Root value={value || NONE} onValueChange={(next) => onChange(next === NONE ? "" : next)}>
      <SelectPrimitive.Trigger
        {...props}
        className={cn(
          "flex h-10 w-full items-center justify-between gap-2 rounded-md border border-input bg-card px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-ring",
          className,
        )}
      >
        <SelectPrimitive.Value />
        <SelectPrimitive.Icon asChild>
          <ChevronDown className="h-4 w-4 opacity-50" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal>
        <SelectPrimitive.Content
          position="popper"
          className="relative z-50 max-h-96 min-w-[max(8rem,var(--radix-select-trigger-width))] translate-y-1 animate-fade-in overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-card"
        >
          <SelectPrimitive.Viewport className="p-1">
            {options.map((option) => (
              <SelectPrimitive.Item
                key={option.value}
                value={option.value || NONE}
                className="relative flex w-full cursor-pointer select-none items-center rounded-md py-1.5 pl-8 pr-2 text-sm outline-none focus:bg-secondary"
              >
                <span className="absolute left-2 flex h-3.5 w-3.5 items-center justify-center">
                  <SelectPrimitive.ItemIndicator>
                    <Check className="h-4 w-4" />
                  </SelectPrimitive.ItemIndicator>
                </span>
                <SelectPrimitive.ItemText>{option.label}</SelectPrimitive.ItemText>
              </SelectPrimitive.Item>
            ))}
          </SelectPrimitive.Viewport>
        </SelectPrimitive.Content>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

export function Toggle({ checked, onChange, disabled, label }: {
  checked: boolean; onChange: (next: boolean) => void; disabled?: boolean; label: string;
}) {
  return (
    <SwitchPrimitive.Root
      checked={checked}
      onCheckedChange={onChange}
      disabled={disabled}
      aria-label={label}
      className="inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent bg-input transition-colors data-[state=checked]:bg-primary disabled:cursor-not-allowed disabled:opacity-50"
    >
      <SwitchPrimitive.Thumb className="pointer-events-none block h-5 w-5 rounded-full bg-white shadow-soft transition-transform data-[state=checked]:translate-x-5" />
    </SwitchPrimitive.Root>
  );
}

// --- data display ------------------------------------------------------------

const STATUS: Record<string, string> = {
  active: "border-transparent bg-primary text-primary-foreground",
  paid: "border-transparent bg-primary text-primary-foreground",
  trial: "border-border text-foreground",
  invited: "border-border text-foreground",
  issued: "border-border text-foreground",
  pending: "border-border text-foreground",
  approved: "border-transparent bg-primary text-primary-foreground",
  rejected: "border-transparent bg-destructive/15 text-destructive",
  suspended: "border-transparent bg-destructive/15 text-destructive",
  void: "border-transparent bg-muted text-muted-foreground line-through",
};

export function Badge({ value }: { value: ClientStatus | string }) {
  return (
    <span className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize", STATUS[value] ?? "border-transparent bg-muted")}>
      {value === "issued" ? "unpaid" : value}
    </span>
  );
}

export function Avatar({ name, src, color }: { name: string; src?: string | null; color?: string }) {
  return src ? (
    <img src={src} alt="" className="h-9 w-9 shrink-0 rounded-full bg-white object-cover" />
  ) : (
    <span
      aria-hidden
      className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold"
      style={color ? { color } : undefined}
    >
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return (
    <div className="scrollbar-thin overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm max-sm:text-xs">
        <thead>
          <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
            {head.map((label, index) => (
              <th key={index} className="px-4 py-3 font-medium">{label}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border [&_td]:px-4 [&_td]:py-3 [&_tr:hover]:bg-card-hover">{children}</tbody>
      </table>
    </div>
  );
}

export function Pagination({ page, onChange }: { page: Page<unknown>["pagination"]; onChange: (page: number) => void }) {
  const start = page.total === 0 ? 0 : (page.page - 1) * page.pageSize + 1;
  const end = Math.min(page.page * page.pageSize, page.total);
  return (
    <nav className="flex flex-col items-center justify-between gap-2 border-t border-border px-4 py-3 sm:flex-row" aria-label="Pages">
      <p className="text-xs text-muted-foreground">
        Showing <span className="font-medium text-foreground">{start}-{end}</span> of{" "}
        <span className="font-medium text-foreground">{page.total}</span>
      </p>
      <div className="flex items-center gap-2">
        <Button variant="soft" size="sm" disabled={page.page <= 1} onClick={() => onChange(page.page - 1)}>
          <ChevronLeft className="h-4 w-4" /> Prev
        </Button>
        <span className="text-xs text-muted-foreground">Page {page.page} of {Math.max(1, page.totalPages)}</span>
        <Button variant="soft" size="sm" disabled={page.page >= page.totalPages} onClick={() => onChange(page.page + 1)}>
          Next <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </nav>
  );
}

// --- states and messages -----------------------------------------------------

export function Spinner({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={cn("animate-spin text-current", className)} role="status" aria-label="Loading">
      <circle cx="12" cy="12" r="9.5" stroke="currentColor" strokeOpacity="0.15" strokeWidth="2.25" />
      <path d="M21.5 12a9.5 9.5 0 0 0-9.5-9.5" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" />
    </svg>
  );
}

/** The console's loading mark: a ring turning around the Swapngo logo. */
export function LoaderRing() {
  return (
    <div className="flex items-center justify-center py-16" role="status" aria-label="Loading">
      <div className="relative flex h-16 w-16 items-center justify-center">
        <svg viewBox="0 0 100 100" fill="none" className="absolute inset-0 h-full w-full animate-[spin_1.6s_linear_infinite]">
          <circle cx="50" cy="50" r="44" stroke="hsl(var(--primary))" strokeOpacity="0.12" strokeWidth="5" />
          <path d="M50 6a44 44 0 0 1 44 44" stroke="hsl(var(--primary))" strokeWidth="5" strokeLinecap="round" />
          <circle cx="94" cy="50" r="4.5" fill="hsl(var(--primary))" />
        </svg>
        <img src={logoMark} alt="" className="h-7 w-7 animate-pulse" />
      </div>
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-secondary text-muted-foreground">
        <Inbox className="h-6 w-6" />
      </div>
      <p className="text-sm font-medium">{title}</p>
      {children && <div className="max-w-xs text-xs text-muted-foreground">{children}</div>}
    </div>
  );
}

export function ErrorState({ message = "Something went wrong.", onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
        <AlertTriangle className="h-6 w-6" />
      </div>
      <p className="text-sm font-medium">{message}</p>
      {onRetry && (
        <Button variant="soft" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function Notice({ children, tone = "plain" }: { children: ReactNode; tone?: "plain" | "danger" }) {
  return (
    <p
      role={tone === "danger" ? "alert" : "status"}
      className={cn(
        "rounded-lg border px-3 py-2 text-sm",
        tone === "danger" ? "border-destructive/30 bg-destructive/10 text-destructive" : "border-border bg-muted",
      )}
    >
      {children}
    </p>
  );
}

/** Loading, failed or loaded. */
export function Loaded<T>({ query, children, bare }: {
  query: { data: T | undefined; error: Error | null; refetch: () => unknown };
  children: (data: T) => ReactNode;
  /** Already inside a card, so draw no card of its own. */
  bare?: boolean;
}) {
  if (query.data !== undefined) return <>{children(query.data)}</>;
  const state = query.error ? <ErrorState message={query.error.message} onRetry={() => query.refetch()} /> : <LoaderRing />;
  return bare ? state : <Panel flush>{state}</Panel>;
}
