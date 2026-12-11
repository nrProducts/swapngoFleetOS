import { supabaseAdmin } from "../config/supabase";
import { businessRule } from "./AppError";

/**
 * The client of the signed-in admin or staff member, worked out from their
 * login. Null only while the project has no clients at all.
 */
export async function clientOfStaff(userId: string): Promise<string | null> {
    const { data, error } = await supabaseAdmin.rpc("client_of_staff", { p_user: userId });
    if (error) throw error;
    return data ?? null;
}

/** The rental company that added this rider. */
export async function clientOfRider(userId: string): Promise<string | null> {
    const { data, error } = await supabaseAdmin.rpc("client_of_rider", { p_user: userId });
    if (error) throw error;
    return data ?? null;
}

/** The client of whoever is signed in. */
export const clientOfUser = (user: { id: string; role: string }) =>
    user.role === "rider" ? clientOfRider(user.id) : clientOfStaff(user.id);

/** For records that cannot exist without a company. */
export async function requireClient(user: { id: string; role: string }): Promise<string> {
    const client = await clientOfUser(user);
    if (!client) throw businessRule("No rental company is set up yet. Add one in Super Admin.");
    return client;
}
