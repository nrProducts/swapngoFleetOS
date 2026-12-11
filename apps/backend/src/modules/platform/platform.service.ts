/**
 * The Super Admin API's only route to the database and to Supabase Auth and
 * Storage.
 *
 * It uses the service-role client, which CLAUDE.md allows for the platform
 * console. All data access goes through platform_* database functions, each of
 * which re-checks that the actor is a platform user and writes the audit log in
 * the same transaction. These functions touch platform tables only: nothing
 * here reads a client's riders, vehicles or money.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { supabaseAdmin } from "../../config/supabase";
import { env } from "../../config/env";
import { AppError, businessRule, conflict, forbidden, notFound } from "../../common/AppError";
import { BRANDING_BUCKET, imageType } from "../../common/clientImages";
import type { AddAdminInput, CreateClientInput } from "./platform.validation";


// The platform_* functions are not in the generated types yet.
const db = supabaseAdmin as unknown as SupabaseClient;

export interface PlatformUser {
    id: string;
    email: string;
    full_name: string;
}

interface DbError {
    code?: string;
    message: string;
}

/** Turns a database error into a safe API error. */
export function toApiError(error: DbError): AppError | DbError {
    switch (error.code) {
        case "23505":
            if (error.message.includes("tenants_slug")) {
                return conflict("That address is already taken.", { slug: "Already taken." });
            }
            if (error.message.includes("uq_saas_invoices_period")) {
                return conflict("There is already an invoice for that period.", {
                    period_start: "Already invoiced.",
                });
            }
            return conflict("That already exists.");
        case "23514":
            // Our own messages are written for people; constraint names are not.
            return businessRule(
                error.message.includes("violates check constraint")
                    ? "One of the values is not allowed."
                    : error.message,
            );
        case "P0002":
            return notFound(error.message);
        case "42501":
            return forbidden("You do not have access to the platform console.");
        default:
            return error;
    }
}

async function call<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
    const { data, error } = await db.rpc(fn, args);
    if (error) throw toApiError(error);
    return data as T;
}

export const whoami = (userId: string) =>
    call<PlatformUser | null>("platform_whoami", { p_user: userId });

export const dashboard = () => call<Record<string, unknown>>("platform_dashboard");

interface Page<T> {
    total: number;
    rows: T[];
}

export const listClients = (q: {
    search: string; status: string; plan: string; sort: string; page: number; pageSize: number;
}) =>
    call<Page<Record<string, unknown>>>("platform_list_clients", {
        p_search: q.search,
        p_status: q.status,
        p_plan: q.plan,
        p_limit: q.pageSize,
        p_offset: (q.page - 1) * q.pageSize,
        p_sort: q.sort,
    });

const publicUrl = (path: string | null) =>
    path ? db.storage.from(BRANDING_BUCKET).getPublicUrl(path).data.publicUrl : null;

export async function getClient(id: string) {
    const detail = await call<{
        client: { logo_path: string | null; icon_path: string | null };
        members: { role: string }[];
    } | null>(
        "platform_get_client",
        { p_tenant: id },
    );
    if (!detail) throw notFound("Client not found.");
    return {
        ...detail,
        // A client's riders are its own business, not the platform's.
        members: detail.members.filter((member) => member.role !== "rider"),
        client: {
            ...detail.client,
            logo_url: publicUrl(detail.client.logo_path),
            icon_url: publicUrl(detail.client.icon_path),
        },
    };
}

export const slugTaken = (slug: string) => call<boolean>("platform_slug_taken", { p_slug: slug });

// --- invitations -------------------------------------------------------------

const inviteRedirect = () => `${env.platformAppUrl.replace(/\/$/, "")}/accept-invite`;

interface Login {
    id: string;
    confirmed: boolean;
}

const findLogin = async (email: string) =>
    (await call<Login[]>("platform_find_login", { p_email: email }))[0];

/** True when the email was handed to the mail service. */
async function sendInvitation(email: string, confirmed: boolean): Promise<boolean> {
    // Someone who already has a login (an administrator of another client, say)
    // cannot be "invited" again, so they get a sign-in link to the same page.
    const { error } = confirmed
        ? await supabaseAdmin.auth.signInWithOtp({
              email,
              options: { shouldCreateUser: false, emailRedirectTo: inviteRedirect() },
          })
        : await supabaseAdmin.auth.admin.inviteUserByEmail(email, { redirectTo: inviteRedirect() });
    if (error) console.warn("[platform] invitation email was not sent", { reason: error.message });
    return !error;
}

/**
 * The login for an administrator's email, created when there is none. `link`
 * records the membership; a login made here is removed if that fails.
 */
async function withAdminLogin<T>(email: string, name: string, link: (userId: string) => Promise<T>) {
    let login = await findLogin(email);
    let createdLogin = false;
    if (!login) {
        // No role in the metadata: what this person may do comes only from the
        // membership row that `link` writes.
        const { data, error } = await supabaseAdmin.auth.admin.createUser({
            email,
            user_metadata: { full_name: name },
        });
        if (error || !data.user) {
            console.error("[platform] could not create the administrator's login", { reason: error?.message });
            throw businessRule("Could not create the administrator's login.", {
                admin_email: "Check this email address.",
            });
        }
        login = { id: data.user.id, confirmed: false };
        createdLogin = true;
    }

    try {
        return { result: await link(login.id), confirmed: login.confirmed };
    } catch (err) {
        // Nothing was recorded, so do not leave a login behind for it.
        if (createdLogin) await supabaseAdmin.auth.admin.deleteUser(login.id);
        throw err;
    }
}

export async function createClient(actor: string, input: CreateClientInput) {
    const { admin_name, admin_email, ...client } = input;
    if (await slugTaken(client.slug)) {
        throw conflict("That address is already taken.", { slug: "Already taken." });
    }

    const { result: id, confirmed } = await withAdminLogin(admin_email, admin_name, (userId) =>
        call<string>("platform_create_client", {
            p_actor: actor,
            p: client,
            p_admin_user: userId,
            p_admin_email: admin_email,
        }),
    );
    return { id, invitation_sent: await sendInvitation(admin_email, confirmed) };
}

export async function addClientAdmin(actor: string, clientId: string, input: AddAdminInput) {
    const { result: status, confirmed } = await withAdminLogin(input.admin_email, input.admin_name, (userId) =>
        call<"invited" | "active">("platform_add_client_admin", {
            p_actor: actor,
            p_tenant: clientId,
            p_admin_user: userId,
            p_admin_email: input.admin_email,
        }),
    );
    // Someone already active here has signed in before; there is nothing to confirm.
    const sent = status === "invited" ? await sendInvitation(input.admin_email, confirmed) : false;
    return { status, invitation_sent: sent };
}

export async function resendInvitation(clientId: string) {
    const detail = await call<{ members: { email: string | null; status: string }[] } | null>(
        "platform_get_client",
        { p_tenant: clientId },
    );
    if (!detail) throw notFound("Client not found.");
    const pending = detail.members.filter((m) => m.status === "invited" && m.email);
    if (pending.length === 0) throw businessRule("No invitation is waiting for this client.");

    let sent = true;
    for (const member of pending) {
        const login = await findLogin(member.email!);
        sent = (await sendInvitation(member.email!, login?.confirmed ?? false)) && sent;
    }
    return { invitation_sent: sent };
}

export const acceptInvitations = (userId: string) =>
    call<number>("platform_accept_invitations", { p_user: userId });

// --- changes -----------------------------------------------------------------

export const updateClient = (actor: string, id: string, patch: object) =>
    call<void>("platform_update_client", { p_actor: actor, p_tenant: id, p: patch });

export const setClientStatus = (actor: string, id: string, suspend: boolean, reason: string | null) =>
    call<void>("platform_set_client_status", {
        p_actor: actor, p_tenant: id, p_suspend: suspend, p_reason: reason,
    });

export async function setBranding(actor: string, id: string, kind: "logo" | "icon", file: Buffer) {
    const type = imageType(file);
    if (!type) throw businessRule("Upload a PNG, JPEG or WebP image.");

    const current = await getClient(id);
    const previous = (current.client as Record<string, unknown>)[`${kind}_path`] as string | null;
    const path = `clients/${id}/branding/${kind}-${randomUUID()}.${type.ext}`;

    const { error } = await db.storage.from(BRANDING_BUCKET).upload(path, file, { contentType: type.mime });
    if (error) throw error;
    await call<void>("platform_set_client_branding", {
        p_actor: actor, p_tenant: id, p_kind: kind, p_path: path,
    });
    if (previous) await db.storage.from(BRANDING_BUCKET).remove([previous]);
    return { url: publicUrl(path) };
}

export const listPlans = () => call<unknown[]>("platform_list_plans");

export const savePlan = (actor: string, key: string, patch: object) =>
    call<void>("platform_save_plan", { p_actor: actor, p_plan_key: key, p: patch });

export const listFeatures = () => call<unknown[]>("platform_list_features");

export const saveFeature = (actor: string, key: string, patch: object) =>
    call<void>("platform_save_feature", { p_actor: actor, p_key: key, p: patch });

export const createInvoice = (
    actor: string,
    clientId: string,
    input: { period_start: string; period_end: string; vehicle_count: number },
) =>
    call<string>("platform_create_invoice", {
        p_actor: actor,
        p_tenant: clientId,
        p_period_start: input.period_start,
        p_period_end: input.period_end,
        p_vehicle_count: input.vehicle_count,
    });

export const setInvoiceStatus = (
    actor: string,
    invoiceId: string,
    input: { status: "paid" | "void"; paid_on?: string | null; payment_reference?: string | null },
) =>
    call<void>("platform_set_invoice_status", {
        p_actor: actor,
        p_invoice: invoiceId,
        p_status: input.status,
        p_paid_on: input.paid_on ?? null,
        p_reference: input.payment_reference ?? null,
    });

export const listInvoices = (q: { status: string; page: number; pageSize: number }) =>
    call<Page<Record<string, unknown>>>("platform_list_invoices", {
        p_status: q.status, p_limit: q.pageSize, p_offset: (q.page - 1) * q.pageSize,
    });

export const listAudit = (q: { page: number; pageSize: number }, clientId: string | null = null) =>
    call<Page<Record<string, unknown>>>("platform_list_audit", {
        p_tenant: clientId, p_limit: q.pageSize, p_offset: (q.page - 1) * q.pageSize,
    });

// --- how clients pay Swapngo -------------------------------------------------

/** Private bucket: payment screenshots clients attach. */
const RECEIPTS_BUCKET = "saas-receipts";

interface PaymentSettings {
    upi_id: string | null;
    payee_name: string | null;
    note: string | null;
    qr_path: string | null;
}

const paymentSettings = () => call<PaymentSettings>("platform_get_payment_settings");

export async function getPaymentSettings() {
    const { qr_path, ...settings } = await paymentSettings();
    return { ...settings, qr_url: publicUrl(qr_path) };
}

export const savePaymentSettings = (actor: string, patch: object) =>
    call<void>("platform_save_payment_settings", { p_actor: actor, p: patch });

export async function setPaymentQr(actor: string, file: Buffer) {
    const type = imageType(file);
    if (!type) throw businessRule("Upload a PNG, JPEG or WebP image.");

    const previous = (await paymentSettings()).qr_path;
    const path = `platform/payment-qr-${randomUUID()}.${type.ext}`;
    const { error } = await db.storage.from(BRANDING_BUCKET).upload(path, file, { contentType: type.mime });
    if (error) throw error;
    await call<void>("platform_set_payment_qr", { p_actor: actor, p_path: path });
    if (previous) await db.storage.from(BRANDING_BUCKET).remove([previous]);
    return { url: publicUrl(path) };
}

export async function removePaymentQr(actor: string) {
    const previous = (await paymentSettings()).qr_path;
    await call<void>("platform_set_payment_qr", { p_actor: actor, p_path: null });
    if (previous) await db.storage.from(BRANDING_BUCKET).remove([previous]);
}

export async function listUpgrades(q: { status: string; page: number; pageSize: number }) {
    const { total, rows } = await call<Page<Record<string, unknown> & { receipt_path: string | null }>>(
        "platform_list_upgrade_requests",
        { p_status: q.status, p_limit: q.pageSize, p_offset: (q.page - 1) * q.pageSize },
    );
    return {
        total,
        // A screenshot is shown through a link that stops working after ten minutes.
        rows: await Promise.all(rows.map(async ({ receipt_path, ...row }) => ({
            ...row,
            receipt_url: receipt_path
                ? (await db.storage.from(RECEIPTS_BUCKET).createSignedUrl(receipt_path, 600)).data?.signedUrl ?? null
                : null,
        }))),
    };
}

export const decideUpgrade = (actor: string, requestId: string, approve: boolean, reason: string | null) =>
    call<void>("platform_decide_upgrade", {
        p_actor: actor, p_request: requestId, p_approve: approve, p_reason: reason,
    });
