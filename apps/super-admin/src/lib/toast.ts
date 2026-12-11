// Success and error messages, worded and timed as in the console
// (apps/admin/src/lib/toastHelpers.ts and store/toastStore.ts).
import { useSyncExternalStore } from "react";
import { ApiError } from "./api";

export interface Toast {
  id: string;
  tone: "success" | "error";
  title: string;
  message: string;
}

const AUTO_DISMISS_MS = 5000;

let toasts: Toast[] = [];
const listeners = new Set<() => void>();

function set(next: Toast[]) {
  toasts = next;
  listeners.forEach((notify) => notify());
}

export const dismissToast = (id: string) => set(toasts.filter((t) => t.id !== id));

function push(toast: Omit<Toast, "id">) {
  const id = crypto.randomUUID();
  set([...toasts, { ...toast, id }]);
  setTimeout(() => dismissToast(id), AUTO_DISMISS_MS);
}

export const useToasts = () =>
  useSyncExternalStore(
    (notify) => {
      listeners.add(notify);
      return () => listeners.delete(notify);
    },
    () => toasts,
  );

export function toastSuccess(title: string, message = "") {
  push({ tone: "success", title, message });
}

/** The server's own words when it gave any, so the toast and an inline banner agree. */
export function toastError(err: unknown, fallbackTitle: string) {
  const message = err instanceof ApiError ? err.message : "Something went wrong. Please try again.";
  push({ tone: "error", title: fallbackTitle, message });
}
