import { supabaseAdmin } from "../config/supabase";
import { businessRule } from "./AppError";

/** A rider can only book at a hub of their own rental company. */
export async function assertRiderHub(riderId: string, hubId: string): Promise<void> {
    const { data, error } = await supabaseAdmin.rpc("rider_hubs", { p_user: riderId });
    if (error) throw error;
    if (!(data ?? []).some((hub) => hub.id === hubId)) {
        throw businessRule("That pickup hub is not available.");
    }
}
