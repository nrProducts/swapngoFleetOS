import { AsyncLocalStorage } from "node:async_hooks";

/**
 * The client a piece of work is running for.
 *
 * Set once per request by requireAuth, from the verified login (never from the
 * URL, a query parameter or the body), and by the few background and public
 * paths that name a client themselves. Everything that reads or writes a
 * client's data through `supabaseAdmin` is scoped to it (see config/tenantScope.ts).
 */
interface TenantStore {
    tenantId: string;
}

const storage = new AsyncLocalStorage<TenantStore>();

/** Runs `work` for one client. Everything it awaits sees the same client. */
export function runWithTenant<T>(tenantId: string, work: () => T): T {
    return storage.run({ tenantId }, work);
}

/** The client of the running request, or null outside one. */
export function currentTenantId(): string | null {
    return storage.getStore()?.tenantId ?? null;
}

/** For code that cannot continue without a client. */
export function requireTenantId(): string {
    const id = currentTenantId();
    if (!id) throw new Error("No client is set for this work.");
    return id;
}
