import { apiClient } from "./httpClient";

/** A pickup point of the signed-in person's own company. */
export interface Hub {
  id: string;
  name: string;
  code: string;
  address_line: string | null;
  city: string | null;
  postal_code: string | null;
  latitude: number | null;
  longitude: number | null;
  is_active: boolean;
}

export type HubInput = Omit<Hub, "id" | "latitude" | "longitude"> & { latitude: number; longitude: number };

export type VehicleCategory = "scooter" | "bike" | "moped";

export interface FleetModel {
  id: string;
  name: string;
  category: VehicleCategory;
  tagline: string | null;
  battery_range_km: number | null;
  top_speed_kmph: number | null;
  charging_time_hours: number | null;
  is_active: boolean;
  license_required: boolean;
  photo_url: string | null;
}

export type FleetModelInput = Omit<FleetModel, "id" | "photo_url">;

export const fetchHubs = () => apiClient.get<Hub[]>("/hubs");
export const createHub = (input: HubInput) => apiClient.post<Hub>("/hubs", input);
export const updateHub = (id: string, input: HubInput) => apiClient.patch<Hub>(`/hubs/${id}`, input);

export const fetchFleetModels = () => apiClient.get<FleetModel[]>("/fleet-models");
export const createFleetModel = (input: FleetModelInput) => apiClient.post<FleetModel>("/fleet-models", input);
export const updateFleetModel = (id: string, input: FleetModelInput) =>
  apiClient.patch<FleetModel>(`/fleet-models/${id}`, input);
export const uploadModelPhoto = (id: string, file: File) => {
  const form = new FormData();
  form.append("file", file);
  return apiClient.putForm<{ photo_url: string }>(`/fleet-models/${id}/photo`, form);
};
