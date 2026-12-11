import { z } from "zod";
import { createBookingBody } from "../bookings/bookings.validation";

export const settingsBody = z
    .object({
        razorpay: z.boolean(),
        upi: z.boolean(),
        cash: z.boolean(),
        card: z.boolean(),
        upi_id: z
            .string()
            .trim()
            .regex(/^[A-Za-z0-9._-]{2,}@[A-Za-z0-9.-]{2,}$/, "Enter a UPI ID like name@bank.")
            .nullish()
            .or(z.literal(""))
            .transform((v) => v || null),
        upi_payee_name: z.string().trim().max(80).nullish().transform((v) => v || null),
    })
    .refine((b) => b.razorpay || b.upi || b.cash || b.card, {
        message: "Turn on at least one way to pay.",
        path: ["razorpay"],
    })
    .refine((b) => !b.upi || !!b.upi_id, { message: "Enter your UPI ID.", path: ["upi_id"] });

/** A rider paying a bill, or booking and paying in one step. */
export const claimBody = z
    .object({
        method: z.enum(["upi", "cash", "card"]),
        reference: z.string().trim().max(60).nullish().transform((v) => v || null),
        invoice_id: z.string().uuid().optional(),
        booking_id: z.string().uuid().optional(),
        booking: createBookingBody.optional(),
    })
    .refine((b) => [b.invoice_id, b.booking_id, b.booking].filter(Boolean).length === 1, {
        message: "Say which bill or booking this is for.",
        path: ["invoice_id"],
    });

export const claimQuery = z.object({
    status: z.enum(["pending", "confirmed", "rejected"]).default("pending"),
});
export const idParam = z.object({ id: z.string().uuid() });
export const rejectBody = z.object({ reason: z.string().trim().min(3, "Say why.").max(200) });

export type SettingsInput = z.infer<typeof settingsBody>;
export type ClaimInput = z.infer<typeof claimBody>;
