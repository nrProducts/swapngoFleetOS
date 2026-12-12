import type { SupabaseClient } from "@supabase/supabase-js";
import { currentTenantId } from "../common/tenantContext";
import { TENANT_TABLES, TENANT_VIEWS } from "./tenantTables";

const SCOPED = new Set<string>([...TENANT_TABLES, ...TENANT_VIEWS]);

/** Thrown when a client's data is touched with no client set. Fails closed. */
export class NoTenantError extends Error {
    constructor(table: string) {
        super(`No client is set, so "${table}" cannot be read or written.`);
        this.name = "NoTenantError";
    }
}

function tenantFor(table: string): string {
    const id = currentTenantId();
    if (!id) throw new NoTenantError(table);
    return id;
}

/** Names the client on rows that do not already say which one they are for. */
function stamped<T>(values: T, tenantId: string): T {
    const add = (row: unknown) =>
        row && typeof row === "object" && !("tenant_id" in (row as object))
            ? { ...(row as object), tenant_id: tenantId }
            : row;
    return (Array.isArray(values) ? values.map(add) : add(values)) as T;
}

/**
 * Wraps a service-role client so that every query on a client-owned table is
 * limited to the client of the running request:
 *
 *   select / update / delete   get `.eq("tenant_id", client)`
 *   insert / upsert            get `tenant_id` set on the rows
 *
 * There is no way to opt out from a call site: code that needs to cross clients
 * (the platform console, a webhook that has to find the client first) imports
 * `supabaseUnscoped` and says so. Outside a request, and with no client set, a
 * client-owned table throws instead of returning everyone's rows.
 */
export function scoped<C extends SupabaseClient<any, any, any>>(raw: C): C {
    return new Proxy(raw, {
        get(target, prop, receiver) {
            if (prop !== "from") return Reflect.get(target, prop, receiver);
            return (table: string) => {
                const builder = (target as any).from(table);
                if (!SCOPED.has(table)) return builder;
                const tenantId = tenantFor(table);
                return {
                    select: (...args: unknown[]) => builder.select(...args).eq("tenant_id", tenantId),
                    insert: (values: unknown, ...rest: unknown[]) => builder.insert(stamped(values, tenantId), ...rest),
                    upsert: (values: unknown, ...rest: unknown[]) => builder.upsert(stamped(values, tenantId), ...rest),
                    update: (values: unknown, ...rest: unknown[]) => builder.update(values, ...rest).eq("tenant_id", tenantId),
                    delete: (...args: unknown[]) => builder.delete(...args).eq("tenant_id", tenantId),
                };
            };
        },
    });
}
