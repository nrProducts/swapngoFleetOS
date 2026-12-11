import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

export const money = (value: number | null | undefined) =>
  value === null || value === undefined
    ? "Not set"
    : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(value);

export const day = (value: string | null | undefined) =>
  value
    ? new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(value))
    : "—";

export const dayTime = (value: string) =>
  new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(
    new Date(value),
  );

/** The date this many days after `from`, or after today as the browser sees it. */
export function dateInDays(days: number, from?: string) {
  const date = from ? new Date(`${from}T00:00:00`) : new Date();
  date.setDate(date.getDate() + days);
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** A trial runs up to and including its last day. */
export const trialOver = (client: { status: string; trial_ends_on: string | null }) =>
  client.status !== "active" && !!client.trial_ends_on && client.trial_ends_on < dateInDays(0);

/** Days after today that a trial still runs; null for a paying client. */
export const trialDaysLeft = (client: { status: string; trial_ends_on: string | null }) =>
  client.status === "active" || !client.trial_ends_on
    ? null
    : Math.round((Date.parse(client.trial_ends_on) - Date.parse(dateInDays(0))) / 86_400_000);

/** "2026-03" -> "Mar" */
export const monthName = (value: string) =>
  new Intl.DateTimeFormat("en-IN", { month: "short" }).format(new Date(`${value}-01T00:00:00`));

export const limit = (value: number | null) => (value === null ? "Unlimited" : value.toLocaleString("en-IN"));

/** An empty box means "no value". */
export const numberOrNull = (value: string) => (value.trim() === "" ? null : Number(value));

export const slugify = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");

const ACTIONS: Record<string, string> = {
  "client.created": "Client added",
  "client.updated": "Client updated",
  "client.suspended": "Client suspended",
  "client.reactivated": "Client reactivated",
  "client.branding_updated": "Branding updated",
  "client.admin_added": "Administrator added",
  "plan.updated": "Plan updated",
  "feature.updated": "Feature updated",
  "invoice.created": "Invoice created",
  "invoice.paid": "Invoice marked paid",
  "invoice.void": "Invoice voided",
  "payment_settings.updated": "Payment details updated",
  "payment_settings.qr_updated": "Payment QR code changed",
  "upgrade.approved": "Upgrade payment approved",
  "upgrade.rejected": "Upgrade payment rejected",
};
export const actionName = (action: string) => ACTIONS[action] ?? action;
