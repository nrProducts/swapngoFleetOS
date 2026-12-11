import { z } from "zod";

const optionalText = (max: number) => z.string().trim().max(max).nullish().transform((v) => v || null);
const optionalNumber = (max: number) => z.number().min(0).max(max).nullish().transform((v) => v ?? null);

export const hubBody = z.object({
    name: z.string().trim().min(2, "Enter the hub's name.").max(80),
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{2,20}$/, "Use 2 to 20 letters, numbers or hyphens."),
    address_line: optionalText(200),
    city: optionalText(80),
    postal_code: optionalText(12),
    latitude: z.number({ message: "Enter the latitude." }).min(-90).max(90),
    longitude: z.number({ message: "Enter the longitude." }).min(-180).max(180),
    is_active: z.boolean().default(true),
});

export const vehicleModelBody = z.object({
    name: z.string().trim().min(2, "Enter the model's name.").max(80),
    category: z.enum(["scooter", "bike", "moped"]).default("scooter"),
    tagline: optionalText(120),
    battery_range_km: optionalNumber(9999),
    top_speed_kmph: optionalNumber(9999),
    charging_time_hours: optionalNumber(999),
    license_required: z.boolean().default(true),
    is_active: z.boolean().default(true),
});

export const idParam = z.object({ id: z.uuid() });

export type HubInput = z.infer<typeof hubBody>;
export type VehicleModelInput = z.infer<typeof vehicleModelBody>;
