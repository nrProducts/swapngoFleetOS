import { supabaseAdmin } from "../../config/supabase";
import { requireClient } from "../../common/clientScope";
import { AuthContext } from "../../types";

export type ListName = "riders" | "bookings" | "payments";

export async function summary(actor: AuthContext, from: string, to: string) {
    const client = await requireClient(actor);
    const { data, error } = await supabaseAdmin.rpc("report_summary", { p_tenant: client, p_from: from, p_to: to });
    if (error) throw error;
    return data;
}

export async function list(actor: AuthContext, name: ListName, from: string, to: string) {
    const client = await requireClient(actor);
    const { data, error } = await supabaseAdmin.rpc(`report_${name}`, { p_tenant: client, p_from: from, p_to: to });
    if (error) throw error;
    return data ?? [];
}
