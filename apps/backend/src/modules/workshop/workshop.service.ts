/** Spare parts stock and repair job cards, always of the signed-in person's company. */
import { supabaseAdmin } from "../../config/supabase";
import { businessRule, conflict, notFound } from "../../common/AppError";
import { requireClient } from "../../common/clientScope";
import { AuthContext } from "../../types";
import { addAdhocCharge } from "../invoices/invoices.service";
import { JobCardInput, JobCardPatch, MovementInput, NewPartInput, PartInput } from "./workshop.validation";

const JOB_COLUMNS =
    "id, number, vehicle_id, rider_id, assigned_to, notes, labour_amount, status, invoice_id, created_at, closed_at";
const OPEN = ["open", "approved"];

function ruleError(error: { code?: string; message?: string }) {
    if (error.code === "23514") return businessRule(error.message ?? "That is not allowed.");
    if (error.code === "23505") return conflict("That part code is already in use.", { code: "Already in use." });
    return error;
}

// --- parts -------------------------------------------------------------------

export async function listParts(actor: AuthContext) {
    const client = await requireClient(actor);
    const { data, error } = await supabaseAdmin.rpc("client_parts", { p_tenant: client });
    if (error) throw error;
    return data ?? [];
}

async function assertModelOfClient(client: string, modelId: string | null) {
    if (!modelId) return;
    const { data, error } = await supabaseAdmin
        .from("vehicle_models").select("id").eq("id", modelId).eq("tenant_id", client).maybeSingle();
    if (error) throw error;
    if (!data) throw notFound("Vehicle model not found.");
}

export async function createPart(actor: AuthContext, { quantity, ...input }: NewPartInput) {
    const client = await requireClient(actor);
    await assertModelOfClient(client, input.vehicle_model_id);
    const { data, error } = await supabaseAdmin
        .from("parts").insert({ ...input, tenant_id: client }).select("id").single();
    if (error) throw ruleError(error);
    if (quantity > 0) {
        try {
            await moveStock(actor, data.id, { quantity, vehicle_id: null, job_card_id: null, note: "Opening stock" });
        } catch (err) {
            // Otherwise saving again would leave two copies of the part.
            await supabaseAdmin.from("parts").delete().eq("id", data.id).eq("tenant_id", client);
            throw err;
        }
    }
    return data;
}

export async function updatePart(actor: AuthContext, id: string, input: PartInput) {
    const client = await requireClient(actor);
    await assertModelOfClient(client, input.vehicle_model_id);
    const { data, error } = await supabaseAdmin
        .from("parts").update(input).eq("id", id).eq("tenant_id", client).select("id").maybeSingle();
    if (error) throw ruleError(error);
    if (!data) throw notFound("Part not found.");
    return data;
}

export async function moveStock(actor: AuthContext, partId: string, input: MovementInput) {
    const client = await requireClient(actor);
    const { error } = await supabaseAdmin.rpc("record_part_movement", {
        p_tenant: client,
        p_part: partId,
        p_quantity: input.quantity,
        p_vehicle: input.vehicle_id,
        p_job_card: input.job_card_id,
        p_note: input.note,
        p_actor: actor.id,
    });
    if (error) throw ruleError(error);
}

// --- job cards ---------------------------------------------------------------

/** The vehicle, rider and assignee named on a card must all be the company's own. */
async function assertOwn(client: string, vehicleId: string | null, riderId: string | null, staffId: string | null) {
    if (vehicleId) {
        const { data, error } = await supabaseAdmin
            .from("vehicles").select("id").eq("id", vehicleId).eq("tenant_id", client).maybeSingle();
        if (error) throw error;
        if (!data) throw notFound("Vehicle not found.");
    }
    if (riderId) {
        const { data, error } = await supabaseAdmin.rpc("client_of_rider", { p_user: riderId });
        if (error) throw error;
        if (data !== client) throw notFound("Rider not found.");
    }
    if (staffId) {
        const { data: user, error } = await supabaseAdmin
            .from("users").select("role").eq("id", staffId).maybeSingle();
        if (error) throw error;
        const { data: owner, error: ownerError } = await supabaseAdmin
            .rpc("client_of_staff", { p_user: staffId });
        if (ownerError) throw ownerError;
        if (!user || user.role === "rider" || owner !== client) throw notFound("Staff member not found.");
    }
}

async function findCard(client: string, id: string) {
    const { data, error } = await supabaseAdmin
        .from("job_cards").select(JOB_COLUMNS).eq("id", id).eq("tenant_id", client).maybeSingle();
    if (error) throw error;
    if (!data) throw notFound("Job card not found.");
    return data;
}

type Card = Awaited<ReturnType<typeof findCard>>;

/** Adds the names, the parts used and the total to each card. */
async function describe(client: string, cards: Card[]) {
    if (!cards.length) return [];
    const people = cards.flatMap((c) => [c.rider_id, c.assigned_to]).filter((v): v is string => !!v);
    const [vehicles, users, moves, parts] = await Promise.all([
        supabaseAdmin.from("vehicles").select("id, registration_number").in("id", cards.map((c) => c.vehicle_id)),
        supabaseAdmin.from("users").select("id, full_name").in("id", people),
        supabaseAdmin.from("part_movements").select("job_card_id, part_id, quantity, unit_price")
            .eq("tenant_id", client).in("job_card_id", cards.map((c) => c.id)),
        supabaseAdmin.from("parts").select("id, name").eq("tenant_id", client),
    ]);
    for (const result of [vehicles, users, moves, parts]) if (result.error) throw result.error;

    const name = (id: string | null) => users.data?.find((u) => u.id === id)?.full_name ?? null;
    return cards.map((card) => {
        const used = (moves.data ?? [])
            .filter((m) => m.job_card_id === card.id)
            .map((m) => ({
                name: parts.data?.find((p) => p.id === m.part_id)?.name ?? "Part",
                quantity: -m.quantity,
                unit_price: Number(m.unit_price),
            }));
        const partsAmount = used.reduce((sum, p) => sum + p.quantity * p.unit_price, 0);
        return {
            ...card,
            vehicle: vehicles.data?.find((v) => v.id === card.vehicle_id)?.registration_number ?? null,
            rider_name: name(card.rider_id),
            assignee_name: name(card.assigned_to),
            parts: used,
            total: Math.round((partsAmount + Number(card.labour_amount)) * 100) / 100,
        };
    });
}

export async function listJobCards(actor: AuthContext, status: string) {
    const client = await requireClient(actor);
    let query = supabaseAdmin.from("job_cards").select(JOB_COLUMNS).eq("tenant_id", client);
    if (status !== "all") query = query.eq("status", status);
    const { data, error } = await query.order("created_at", { ascending: false }).limit(200);
    if (error) throw error;
    return describe(client, data ?? []);
}

export async function createJobCard(actor: AuthContext, input: JobCardInput) {
    const client = await requireClient(actor);
    await assertOwn(client, input.vehicle_id, input.rider_id, input.assigned_to);
    const { data, error } = await supabaseAdmin
        .from("job_cards")
        .insert({ ...input, tenant_id: client, created_by: actor.id })
        .select("id")
        .single();
    if (error) throw error;
    return data;
}

export async function updateJobCard(actor: AuthContext, id: string, input: JobCardPatch) {
    const client = await requireClient(actor);
    const card = await findCard(client, id);
    if (!OPEN.includes(card.status)) throw conflict("This job card is closed.");
    await assertOwn(client, null, input.rider_id, input.assigned_to);
    const { error } = await supabaseAdmin.from("job_cards").update(input).eq("id", id).eq("tenant_id", client);
    if (error) throw error;
}

/** Changes the status only if the card is still in one of the expected states. */
type StatusPatch = { status: string; closed_at?: string; approved_at?: string; approved_by?: string };

async function advance(client: string, id: string, from: string[], patch: StatusPatch) {
    const { data, error } = await supabaseAdmin
        .from("job_cards").update(patch).eq("id", id).eq("tenant_id", client).in("status", from)
        .select("id").maybeSingle();
    if (error) throw error;
    if (!data) throw conflict("This job card has already moved on.");
}

export async function approveJobCard(actor: AuthContext, id: string) {
    const client = await requireClient(actor);
    await advance(client, id, ["open"], {
        status: "approved", approved_by: actor.id, approved_at: new Date().toISOString(),
    });
}

export async function cancelJobCard(actor: AuthContext, id: string) {
    const client = await requireClient(actor);
    const [card] = await describe(client, [await findCard(client, id)]);
    if (card.parts.length) throw businessRule("Parts were used on this card. Complete it instead.");
    await advance(client, id, OPEN, { status: "cancelled", closed_at: new Date().toISOString() });
}

export async function completeJobCard(actor: AuthContext, id: string, billRider: boolean) {
    const client = await requireClient(actor);
    const [card] = await describe(client, [await findCard(client, id)]);
    if (billRider && (!card.rider_id || card.total <= 0)) {
        throw businessRule("Billing needs a rider and an amount on the card.");
    }
    await advance(client, id, ["approved"], { status: "completed", closed_at: new Date().toISOString() });
    if (!billRider) return;

    try {
        const invoice = await addAdhocCharge(
            { userId: card.rider_id!, items: [{ description: `Repair, job card #${card.number}`, amount: card.total }] },
            actor,
        );
        await supabaseAdmin.from("job_cards").update({ invoice_id: invoice.id }).eq("id", id).eq("tenant_id", client);
    } catch (err) {
        // Not billed, so the card stays approved and can be completed again.
        await supabaseAdmin.from("job_cards")
            .update({ status: "approved", closed_at: null }).eq("id", id).eq("tenant_id", client);
        throw err;
    }
}
