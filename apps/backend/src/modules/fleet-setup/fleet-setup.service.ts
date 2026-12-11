/**
 * A client's own pickup hubs and vehicle models. The client always comes from
 * the signed-in person, and every read and write is limited to it.
 */
import { supabaseAdmin } from "../../config/supabase";
import { conflict, notFound } from "../../common/AppError";
import { clientOfStaff } from "../../common/clientScope";
import { publicImageUrl, removeClientImage, storeClientImage } from "../../common/clientImages";
import { HubInput, VehicleModelInput } from "./fleet-setup.validation";

const HUB_COLUMNS = "id, name, code, address_line, city, postal_code, latitude, longitude, is_active";
const MODEL_COLUMNS =
    "id, name, category, tagline, battery_range_km, top_speed_kmph, charging_time_hours, is_active, license_required, photo_path";

const withPhoto = <T extends { photo_path: string | null }>({ photo_path, ...model }: T) => ({
    ...model,
    photo_url: publicImageUrl(photo_path),
});

/** PostgREST reads a geography value from this text form (longitude first). */
const point = (input: HubInput) => `SRID=4326;POINT(${input.longitude} ${input.latitude})`;

const hubRow = ({ latitude, longitude, ...rest }: HubInput) => ({
    ...rest,
    location: point({ ...rest, latitude, longitude }),
});

function hubError(error: { code?: string; message?: string }) {
    return error.code === "23505"
        ? conflict("That hub code is already in use.", { code: "Already in use." })
        : error;
}

export async function listHubs(actorId: string) {
    const client = await clientOfStaff(actorId);
    let query = supabaseAdmin.from("hubs").select(HUB_COLUMNS).is("deleted_at", null).order("name");
    query = client ? query.eq("tenant_id", client) : query.is("tenant_id", null);
    const { data, error } = await query;
    if (error) throw error;
    return data ?? [];
}

export async function createHub(actorId: string, input: HubInput) {
    const client = await clientOfStaff(actorId);
    const { data, error } = await supabaseAdmin
        .from("hubs")
        .insert({ ...hubRow(input), tenant_id: client })
        .select(HUB_COLUMNS)
        .single();
    if (error) throw hubError(error);
    return data;
}

export async function updateHub(actorId: string, id: string, input: HubInput) {
    const client = await clientOfStaff(actorId);
    let query = supabaseAdmin.from("hubs").update(hubRow(input)).eq("id", id).is("deleted_at", null);
    query = client ? query.eq("tenant_id", client) : query.is("tenant_id", null);
    const { data, error } = await query.select(HUB_COLUMNS).maybeSingle();
    if (error) throw hubError(error);
    if (!data) throw notFound("Hub not found.");
    return data;
}

export async function listVehicleModels(actorId: string) {
    const client = await clientOfStaff(actorId);
    let query = supabaseAdmin.from("vehicle_models").select(MODEL_COLUMNS).is("deleted_at", null).order("name");
    query = client ? query.eq("tenant_id", client) : query.is("tenant_id", null);
    const { data, error } = await query;
    if (error) throw error;
    return (data ?? []).map(withPhoto);
}

/** Two models of one client may not share a name. */
async function assertModelNameFree(client: string | null, name: string, exceptId?: string) {
    // ilike with its wildcards escaped is a case-insensitive equals.
    let query = supabaseAdmin
        .from("vehicle_models")
        .select("id")
        .is("deleted_at", null)
        .ilike("name", name.replace(/[\\%_]/g, "\\$&"));
    query = client ? query.eq("tenant_id", client) : query.is("tenant_id", null);
    if (exceptId) query = query.neq("id", exceptId);
    const { data, error } = await query.limit(1);
    if (error) throw error;
    if (data?.length) throw conflict("A model with this name already exists.", { name: "Already in use." });
}

export async function createVehicleModel(actorId: string, input: VehicleModelInput) {
    const client = await clientOfStaff(actorId);
    await assertModelNameFree(client, input.name);
    const { data, error } = await supabaseAdmin
        .from("vehicle_models")
        .insert({ ...input, tenant_id: client })
        .select(MODEL_COLUMNS)
        .single();
    if (error) throw error;
    return withPhoto(data);
}

export async function updateVehicleModel(actorId: string, id: string, input: VehicleModelInput) {
    const client = await clientOfStaff(actorId);
    await assertModelNameFree(client, input.name, id);
    let query = supabaseAdmin.from("vehicle_models").update(input).eq("id", id).is("deleted_at", null);
    query = client ? query.eq("tenant_id", client) : query.is("tenant_id", null);
    const { data, error } = await query.select(MODEL_COLUMNS).maybeSingle();
    if (error) throw error;
    if (!data) throw notFound("Vehicle model not found.");
    return withPhoto(data);
}

export async function setModelPhoto(actorId: string, id: string, file: Buffer) {
    const client = await clientOfStaff(actorId);
    let query = supabaseAdmin.from("vehicle_models").select("photo_path").eq("id", id).is("deleted_at", null);
    query = client ? query.eq("tenant_id", client) : query.is("tenant_id", null);
    const { data: model, error } = await query.maybeSingle();
    if (error) throw error;
    if (!model || !client) throw notFound("Vehicle model not found.");

    const path = await storeClientImage(client, "models", "photo", file);
    const { error: saveError } = await supabaseAdmin
        .from("vehicle_models").update({ photo_path: path }).eq("id", id).eq("tenant_id", client);
    if (saveError) throw saveError;
    await removeClientImage(model.photo_path);
    return { photo_url: publicImageUrl(path) };
}
