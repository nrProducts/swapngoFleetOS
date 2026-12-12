import type { NextFunction, Request, Response } from "express";
import { platformTables } from "../config/supabase";
import { env } from "../config/env";
import { runWithTenant } from "../common/tenantContext";

/**
 * The marketing site (apps/site) has no signed-in person, so no client of its
 * own to read from. It shows one client's plans and fleet: the one named by
 * PUBLIC_SITE_CLIENT_SLUG on the server, or the first client when that is unset.
 * The visitor cannot choose it — it is never read from the request.
 */
let cached: { id: string | null; at: number } | null = null;
const KEEP_MS = 60_000;

export async function siteClientId(): Promise<string | null> {
    if (cached && Date.now() - cached.at < KEEP_MS) return cached.id;
    let query = platformTables.from("tenants").select("id").neq("status", "suspended");
    query = env.publicSiteClientSlug
        ? query.eq("slug", env.publicSiteClientSlug)
        : query.order("created_at", { ascending: true }).order("id", { ascending: true });
    const { data, error } = await query.limit(1).maybeSingle();
    if (error) throw error;
    cached = { id: (data as { id: string } | null)?.id ?? null, at: Date.now() };
    return cached.id;
}

export async function publicSiteClient(_req: Request, _res: Response, next: NextFunction): Promise<void> {
    try {
        const id = await siteClientId();
        if (!id) return next();
        runWithTenant(id, () => next());
    } catch (err) {
        // No client to show: pages that need one fail on their own, but a form
        // that does not (the contact form) still works.
        console.error("[public] could not work out which client the site shows", err);
        next();
    }
}
