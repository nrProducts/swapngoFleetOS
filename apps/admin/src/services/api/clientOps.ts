import { apiClient } from "./httpClient";

// --- how the company takes money ---------------------------------------------
export interface PaymentSettings {
  razorpay: boolean;
  upi: boolean;
  cash: boolean;
  card: boolean;
  upi_id: string | null;
  upi_payee_name: string | null;
}

export interface PaymentClaim {
  id: string;
  method: "upi" | "cash" | "card";
  amount: number;
  reference: string | null;
  created_at: string;
  rider_name: string | null;
  rider_phone: string | null;
  invoice_number: string | null;
}

export const fetchPaymentSettings = () => apiClient.get<PaymentSettings>("/payment-methods");
export const savePaymentSettings = (input: PaymentSettings) => apiClient.put<PaymentSettings>("/payment-methods", input);
export const fetchPaymentClaims = () => apiClient.get<PaymentClaim[]>("/payment-methods/claims", { status: "pending" });
export const confirmPaymentClaim = (id: string) => apiClient.post(`/payment-methods/claims/${id}/confirm`);
export const rejectPaymentClaim = (id: string, reason: string) =>
  apiClient.post(`/payment-methods/claims/${id}/reject`, { reason });

// --- spare parts -------------------------------------------------------------
export interface Part {
  id: string;
  name: string;
  code: string | null;
  vehicle_model_id: string | null;
  model_name: string | null;
  unit_price: number;
  is_active: boolean;
  stock: number;
}

export type PartInput = Pick<Part, "name" | "code" | "vehicle_model_id" | "unit_price" | "is_active"> & {
  /** The number on the shelf, sent only for a new part. Later changes go through stock moves. */
  quantity?: number;
};

export interface StockMove {
  quantity: number;
  vehicle_id?: string | null;
  job_card_id?: string | null;
  note?: string | null;
}

export const fetchParts = () => apiClient.get<Part[]>("/parts");
export const savePart = (id: string | undefined, input: PartInput) =>
  id ? apiClient.patch(`/parts/${id}`, input) : apiClient.post("/parts", input);
export const moveStock = (partId: string, move: StockMove) => apiClient.post(`/parts/${partId}/movements`, move);

// --- job cards ---------------------------------------------------------------
export type JobStatus = "open" | "approved" | "completed" | "cancelled";

export interface JobCard {
  id: string;
  number: number;
  vehicle_id: string;
  vehicle: string | null;
  rider_id: string | null;
  rider_name: string | null;
  assigned_to: string | null;
  assignee_name: string | null;
  notes: string | null;
  labour_amount: number;
  status: JobStatus;
  invoice_id: string | null;
  created_at: string;
  parts: { name: string; quantity: number; unit_price: number }[];
  total: number;
}

export interface JobCardInput {
  vehicle_id: string;
  rider_id: string | null;
  assigned_to: string | null;
  notes: string | null;
  labour_amount: number;
}

export const fetchJobCards = () => apiClient.get<JobCard[]>("/job-cards");
export const createJobCard = (input: JobCardInput) => apiClient.post("/job-cards", input);
export const approveJobCard = (id: string) => apiClient.post(`/job-cards/${id}/approve`);
export const cancelJobCard = (id: string) => apiClient.post(`/job-cards/${id}/cancel`);
export const completeJobCard = (id: string, billRider: boolean) =>
  apiClient.post(`/job-cards/${id}/complete`, { bill_rider: billRider });

// --- rider app banners -------------------------------------------------------
export interface Banner {
  slot: number;
  url: string;
}

export const fetchBanners = () => apiClient.get<Banner[]>("/app-banners");
export const saveBanner = (slot: number, file: File) => {
  const form = new FormData();
  form.append("file", file);
  return apiClient.putForm<Banner>(`/app-banners/${slot}`, form);
};
export const removeBanner = (slot: number) => apiClient.delete(`/app-banners/${slot}`);

// --- reports -----------------------------------------------------------------
export interface ReportSummary {
  new_riders: number;
  bookings: number;
  pickups: number;
  returns: number;
  collected: number;
  collected_by_method: Record<string, number>;
  funnel: { signups: number; kyc_verified: number; booked: number; renewed: number };
}

export type ReportList = "riders" | "bookings" | "payments";

export const fetchReportSummary = (from: string, to: string) =>
  apiClient.get<ReportSummary>("/client-reports/summary", { from, to });
export const fetchReportList = (list: ReportList, from: string, to: string) =>
  apiClient.get<Record<string, unknown>[]>(`/client-reports/lists/${list}`, { from, to });
