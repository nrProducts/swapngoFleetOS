import { apiClient } from "./httpClient";

export interface UpgradePlan {
  key: string;
  name: string;
  description: string | null;
  price_per_vehicle: number | null;
  max_vehicles: number | null;
  max_riders: number | null;
  max_staff: number | null;
}

export interface UpgradePayment {
  id: string;
  status: "pending" | "approved" | "rejected";
  plan_name: string;
  vehicle_count: number;
  amount: number;
  reference: string | null;
  reject_reason: string | null;
  created_at: string;
}

/** The signed-in person's company and its plan with Swapngo. */
export interface Subscription {
  client_name: string;
  status: "trial" | "active" | "suspended";
  trial_ends_on: string | null;
  /** Days after today that the trial still runs; null for a paying company. */
  days_left: number | null;
  /** True once the trial is over: only this and signing in still work. */
  blocked: boolean;
  // Sent to administrators only.
  plan_key?: string;
  plan_name?: string;
  vehicle_count?: number;
  plans?: UpgradePlan[];
  payment?: { upi_id: string | null; payee_name: string | null; note: string | null; qr_url: string | null };
  request?: UpgradePayment | null;
}

export const fetchSubscription = () => apiClient.get<Subscription | null>("/subscription");

export function sendUpgradePayment(input: {
  plan_key: string;
  vehicle_count: number;
  amount: number;
  reference: string;
  receipt: File | null;
}) {
  const body = new FormData();
  body.set("plan_key", input.plan_key);
  body.set("vehicle_count", String(input.vehicle_count));
  body.set("amount", String(input.amount));
  body.set("reference", input.reference);
  if (input.receipt) body.set("receipt", input.receipt);
  return apiClient.postForm<{ ok: true }>("/subscription/payments", body);
}
