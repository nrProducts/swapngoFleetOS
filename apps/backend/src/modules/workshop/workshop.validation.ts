import { z } from "zod";

const money = z.number().min(0).max(1_000_000);
const optionalText = (max: number) => z.string().trim().max(max).nullish().transform((v) => v || null);
const optionalId = z.string().uuid().nullish().transform((v) => v ?? null);

export const idParam = z.object({ id: z.string().uuid() });

export const partBody = z.object({
    name: z.string().trim().min(2, "Enter the part's name.").max(80),
    code: optionalText(40),
    vehicle_model_id: optionalId,
    unit_price: money.default(0),
    is_active: z.boolean().default(true),
});

/** A new part may arrive with the number already on the shelf. */
export const newPartBody = partBody.extend({
    quantity: z.number().int().min(0, "Count cannot be negative.").max(10_000).default(0),
});

export const movementBody = z.object({
    quantity: z.number().int().min(-10_000).max(10_000).refine((n) => n !== 0, "Enter a quantity."),
    vehicle_id: optionalId,
    job_card_id: optionalId,
    note: optionalText(200),
});

export const jobCardBody = z.object({
    vehicle_id: z.string().uuid("Select a vehicle."),
    rider_id: optionalId,
    assigned_to: optionalId,
    notes: optionalText(1000),
    labour_amount: money.default(0),
});

export const jobCardPatch = jobCardBody.omit({ vehicle_id: true });
export const completeBody = z.object({ bill_rider: z.boolean().default(false) });
export const jobCardQuery = z.object({
    status: z.enum(["open", "approved", "completed", "cancelled", "all"]).default("all"),
});

export type PartInput = z.infer<typeof partBody>;
export type NewPartInput = z.infer<typeof newPartBody>;
export type MovementInput = z.infer<typeof movementBody>;
export type JobCardInput = z.infer<typeof jobCardBody>;
export type JobCardPatch = z.infer<typeof jobCardPatch>;
