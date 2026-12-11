/**
 * How each company takes money, and riders' "I paid" / "I will pay at the hub"
 * claims. An admin confirming a claim records it exactly like cash at the hub.
 */
import { supabaseAdmin } from "../../config/supabase";
import { businessRule, conflict, notFound } from "../../common/AppError";
import { clientOfStaff, clientOfUser, requireClient } from "../../common/clientScope";
import { AuthContext } from "../../types";
import { createBooking } from "../bookings/bookings.service";
import { ensureBookingInvoice, invoiceAmountDue, recordOfflinePayment } from "../payments/payments.service";
import { ClaimInput, SettingsInput } from "./payment-methods.validation";

/** How long a booking is held while an admin checks the money. */
const HOLD_HOURS = 48;

const CLAIM_COLUMNS = "id, user_id, invoice_id, method, amount, reference, status, reject_reason, created_at";

async function readSettings(client: string | null) {
    const { data, error } = client
        ? await supabaseAdmin.from("client_payment_settings").select("*").eq("tenant_id", client).maybeSingle()
        : { data: null, error: null };
    if (error) throw error;
    // A company that has not chosen keeps online payment only.
    return {
        razorpay: data?.razorpay_enabled ?? true,
        upi: data?.upi_enabled ?? false,
        cash: data?.cash_enabled ?? false,
        card: data?.card_enabled ?? false,
        upi_id: data?.upi_id ?? null,
        upi_payee_name: data?.upi_payee_name ?? null,
    };
}

export async function getSettings(actor: AuthContext) {
    return readSettings(await clientOfUser(actor));
}

export async function saveSettings(actor: AuthContext, input: SettingsInput) {
    const client = await requireClient(actor);
    const { error } = await supabaseAdmin.from("client_payment_settings").upsert(
        {
            tenant_id: client,
            razorpay_enabled: input.razorpay,
            upi_enabled: input.upi,
            cash_enabled: input.cash,
            card_enabled: input.card,
            upi_id: input.upi_id,
            upi_payee_name: input.upi_payee_name,
            updated_by: actor.id,
            updated_at: new Date().toISOString(),
        },
        { onConflict: "tenant_id" },
    );
    if (error) throw error;
    return readSettings(client);
}

export async function submitClaim(actor: AuthContext, input: ClaimInput) {
    // Checked first, so a refused method never leaves a booking behind.
    const settings = await getSettings(actor);
    if (!settings[input.method]) throw businessRule("This way of paying is not available.");

    let invoiceId = input.invoice_id;
    if (!invoiceId) {
        const bookingId = input.booking_id ?? (await createBooking(input.booking!, actor)).id;
        invoiceId = await ensureBookingInvoice(bookingId, actor.id, actor.id);
    }

    const { data: invoice, error } = await supabaseAdmin
        .from("invoices")
        .select("id")
        .eq("id", invoiceId)
        .eq("user_id", actor.id)
        .maybeSingle();
    if (error) throw error;
    if (!invoice) throw notFound("Bill not found.");

    const amount = await invoiceAmountDue(invoiceId);
    if (amount <= 0) throw conflict("This bill has already been paid.");

    const { data: claimId, error: claimError } = await supabaseAdmin.rpc("submit_payment_claim", {
        p_user: actor.id,
        p_invoice: invoiceId,
        p_method: input.method,
        p_amount: amount,
        p_reference: input.reference,
        p_hold_hours: HOLD_HOURS,
    });
    if (claimError) {
        throw claimError.code === "23514" ? businessRule(claimError.message) : claimError;
    }
    return { id: claimId, invoice_id: invoiceId, method: input.method, amount, status: "pending" };
}

export async function listMyClaims(actor: AuthContext) {
    const { data, error } = await supabaseAdmin
        .from("payment_claims")
        .select(CLAIM_COLUMNS)
        .eq("user_id", actor.id)
        .order("created_at", { ascending: false })
        .limit(10);
    if (error) throw error;
    return withBookingIds(data ?? []);
}

/** The booking each claim's bill belongs to, so the app can show it there. */
async function withBookingIds<T extends { invoice_id: string }>(claims: T[]) {
    if (!claims.length) return [];
    const invoices = await supabaseAdmin
        .from("invoices").select("id, subscription_id").in("id", claims.map((c) => c.invoice_id));
    if (invoices.error) throw invoices.error;
    const ids = (invoices.data ?? []).map((i) => i.subscription_id).filter((id): id is string => !!id);
    const subscriptions = ids.length
        ? await supabaseAdmin.from("subscriptions").select("id, booking_id").in("id", ids)
        : { data: [], error: null };
    if (subscriptions.error) throw subscriptions.error;
    return claims.map((claim) => {
        const subscriptionId = invoices.data?.find((i) => i.id === claim.invoice_id)?.subscription_id;
        return {
            ...claim,
            booking_id: subscriptions.data?.find((s) => s.id === subscriptionId)?.booking_id ?? null,
        };
    });
}

export async function listClaims(actor: AuthContext, status: string) {
    const client = await clientOfStaff(actor.id);
    if (!client) return [];
    const { data, error } = await supabaseAdmin
        .from("payment_claims")
        .select(CLAIM_COLUMNS)
        .eq("tenant_id", client)
        .eq("status", status)
        .order("created_at", { ascending: false })
        .limit(100);
    if (error) throw error;
    const claims = data ?? [];
    if (!claims.length) return [];

    const [users, invoices] = await Promise.all([
        supabaseAdmin.from("users").select("id, full_name, phone").in("id", claims.map((c) => c.user_id)),
        supabaseAdmin.from("invoices").select("id, invoice_number").in("id", claims.map((c) => c.invoice_id)),
    ]);
    if (users.error) throw users.error;
    if (invoices.error) throw invoices.error;
    return claims.map((claim) => {
        const user = users.data?.find((u) => u.id === claim.user_id);
        const invoice = invoices.data?.find((i) => i.id === claim.invoice_id);
        return {
            ...claim,
            rider_name: user?.full_name ?? null,
            rider_phone: user?.phone ?? null,
            invoice_number: invoice?.invoice_number ?? null,
        };
    });
}

/** Moves one pending claim of the actor's company to a decision; only one admin can win. */
async function decide(actor: AuthContext, id: string, status: "confirmed" | "rejected", reason: string | null) {
    const client = await requireClient(actor);
    const { data, error } = await supabaseAdmin
        .from("payment_claims")
        .update({ status, reject_reason: reason, decided_by: actor.id, decided_at: new Date().toISOString() })
        .eq("id", id)
        .eq("tenant_id", client)
        .eq("status", "pending")
        .select(CLAIM_COLUMNS)
        .maybeSingle();
    if (error) throw error;
    if (!data) throw conflict("This payment was already handled.");
    return data;
}

export async function confirmClaim(actor: AuthContext, id: string) {
    const claim = await decide(actor, id, "confirmed", null);
    try {
        await recordOfflinePayment(claim.invoice_id, claim.method as "upi" | "cash" | "card", actor);
    } catch (err) {
        // Nothing was recorded, so the claim goes back in the queue.
        await supabaseAdmin
            .from("payment_claims")
            .update({ status: "pending", decided_by: null, decided_at: null })
            .eq("id", id);
        throw err;
    }
    return claim;
}

export const rejectClaim = (actor: AuthContext, id: string, reason: string) =>
    decide(actor, id, "rejected", reason);
