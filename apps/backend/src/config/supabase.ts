import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "./env";
import { scoped } from "./tenantScope";
import type { Database } from "../types/database.types";

// Service-role client: full DB access, bypasses RLS. Use ONLY server-side.
const raw = createClient<Database>(env.supabaseUrl, env.supabaseServiceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
});

/**
 * What request code uses. Every query on a client-owned table is limited to the
 * client of the running request (see tenantScope.ts and common/tenantContext.ts).
 */
export const supabaseAdmin = scoped(raw);

/**
 * Not limited to a client. Only for the platform console (Super Admin), for
 * looking a client up before there is one to scope to (sign-in, webhooks), and
 * for shared tables. Every use should say why.
 */
export const supabaseUnscoped = raw;

/**
 * The platform tables (tenants, memberships, plans) are not in the generated
 * types, so they are reached through this untyped view of the same client.
 * Not limited to a client.
 */
export const platformTables = raw as unknown as SupabaseClient;
