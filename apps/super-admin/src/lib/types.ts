export type ClientStatus = "trial" | "active" | "suspended";

export interface Page<T> {
  data: T[];
  pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

export interface ClientRow {
  id: string;
  name: string;
  slug: string;
  status: ClientStatus;
  city: string | null;
  contact_email: string;
  primary_color: string;
  plan_key: string;
  plan_name: string;
  billable_vehicles: number;
  price_per_vehicle: number | null;
  trial_ends_on: string | null;
  created_at: string;
}

export interface Plan {
  id: string;
  key: string;
  name: string;
  description: string | null;
  price_per_vehicle: number | null;
  max_vehicles: number | null;
  max_riders: number | null;
  max_staff: number | null;
  features: string[];
  client_count: number;
}

export interface Feature {
  key: string;
  name: string;
  description: string | null;
  app: "admin" | "rider" | "both";
  is_core: boolean;
  is_available: boolean;
  plans: string[];
  override_count: number;
}

export interface ClientFeature {
  key: string;
  name: string;
  app: string;
  is_core: boolean;
  is_available: boolean;
  in_plan: boolean;
  override: boolean | null;
  enabled: boolean;
}

export interface Invoice {
  id: string;
  tenant_id: string;
  number: string;
  period_start: string;
  period_end: string;
  vehicle_count: number;
  price_per_vehicle: number;
  amount: number;
  status: "issued" | "paid" | "void";
  paid_on: string | null;
  payment_reference: string | null;
  client_name?: string;
}

export interface Client {
  id: string;
  name: string;
  slug: string;
  legal_name: string | null;
  gstin: string | null;
  contact_name: string | null;
  contact_email: string;
  contact_phone: string | null;
  address_line: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  primary_color: string;
  timezone: string;
  status: ClientStatus;
  trial_ends_on: string | null;
  suspended_reason: string | null;
  max_vehicles_override: number | null;
  max_riders_override: number | null;
  max_staff_override: number | null;
  logo_url: string | null;
  icon_url: string | null;
  created_at: string;
}

export interface ClientMember {
  user_id: string;
  email: string | null;
  role: string;
  status: string;
  created_at: string;
}

export interface ClientDetail {
  client: Client;
  subscription: { custom_price_per_vehicle: number | null; billable_vehicles: number; started_on: string };
  plan: Omit<Plan, "features" | "client_count">;
  features: ClientFeature[];
  members: ClientMember[];
  invoices: Invoice[];
}

export interface PaymentDetails {
  upi_id: string | null;
  payee_name: string | null;
  note: string | null;
  qr_url: string | null;
}

export interface UpgradeRequest {
  id: string;
  tenant_id: string;
  client_name: string;
  plan_name: string;
  vehicle_count: number;
  expected_amount: number | null;
  amount: number;
  reference: string | null;
  receipt_url: string | null;
  status: "pending" | "approved" | "rejected";
  reject_reason: string | null;
  submitted_by_email: string | null;
  created_at: string;
}

export interface AuditEntry {
  id: number;
  at: string;
  actor_email: string;
  action: string;
  tenant_id: string | null;
  client_name: string | null;
  detail: Record<string, unknown>;
}

export interface Dashboard {
  total_clients: number;
  active_clients: number;
  trial_clients: number;
  suspended_clients: number;
  billable_vehicles: number;
  monthly_revenue: number;
  unpaid_amount: number;
  paid_amount: number;
  by_plan: { key: string; name: string; clients: number }[];
  monthly: { month: string; new_clients: number; collected: number }[];
}
