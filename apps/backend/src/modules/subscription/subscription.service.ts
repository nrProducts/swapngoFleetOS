/**
 * The signed-in person's own client: its plan, its trial and its payment to
 * Swapngo. The database works out the client from the user; it is never passed in.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { supabaseAdmin } from "../../config/supabase";
import { businessRule, forbidden } from "../../common/AppError";
import { imageType, publicImageUrl } from "../../common/clientImages";
import { requireClient } from "../../common/clientScope";
import type { AuthContext } from "../../types";

export const RECEIPTS_BUCKET = "saas-receipts";

// The functions and bucket below are not in the generated types yet.
const db = supabaseAdmin as unknown as SupabaseClient;

interface Overview {
    client_name: string;
    status: string;
    trial_ends_on: string | null;
    days_left: number | null;
    blocked: boolean;
    payment: { upi_id: string | null; payee_name: string | null; note: string | null; qr_path: string | null };
    [key: string]: unknown;
}

export async function getSubscription(actor: AuthContext) {
    const { data, error } = await db.rpc("client_subscription", { p_user: actor.id });
    if (error) throw error;
    const overview = data as Overview | null;
    if (!overview) return null;

    const { payment, ...rest } = overview;
    // Staff learn that the trial ended; money is the administrator's business.
    if (actor.role !== "admin") {
        const { client_name, status, trial_ends_on, days_left, blocked } = rest;
        return { client_name, status, trial_ends_on, days_left, blocked };
    }
    const { qr_path, ...pay } = payment;
    return { ...rest, payment: { ...pay, qr_url: publicImageUrl(qr_path) } };
}

export async function submitPayment(
    actor: AuthContext,
    input: { plan_key: string; vehicle_count: number; amount: number; reference: string },
    receipt?: Buffer,
) {
    if (!input.reference && !receipt) {
        throw businessRule("Enter the payment reference or attach the receipt.", {
            reference: "Enter this or attach the receipt.",
        });
    }

    let path: string | null = null;
    if (receipt) {
        const type = imageType(receipt);
        if (!type) throw businessRule("Attach a PNG, JPEG or WebP image of the receipt.");
        path = `clients/${await requireClient(actor)}/receipts/${randomUUID()}.${type.ext}`;
        const { error } = await db.storage.from(RECEIPTS_BUCKET).upload(path, receipt, { contentType: type.mime });
        if (error) throw error;
    }

    const { error } = await db.rpc("submit_upgrade_payment", {
        p_user: actor.id,
        p_plan_key: input.plan_key,
        p_vehicle_count: input.vehicle_count,
        p_amount: input.amount,
        p_reference: input.reference,
        p_receipt_path: path,
    });
    if (!error) return;

    // Nothing was recorded, so do not keep the screenshot.
    if (path) await db.storage.from(RECEIPTS_BUCKET).remove([path]);
    // Messages raised by the function are written for people.
    if (error.code === "23514") throw businessRule(error.message);
    if (error.code === "42501") throw forbidden("Only an administrator can send a payment.");
    throw error;
}
