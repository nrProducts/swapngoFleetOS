import { beforeEach, describe, expect, it, vi } from "vitest";

/** A staff account on its one-time password can only read its session and set a new one. */
const h = vi.hoisted(() => ({
    role: "admin" as string,
    mustChange: true as boolean | null,
    asArray: false,
}));

vi.mock("../src/config/supabase", () => {
    const query = (row: unknown) => {
        const chain: Record<string, unknown> = {};
        for (const method of ["select", "eq", "update"]) chain[method] = () => chain;
        chain.maybeSingle = async () => ({ data: row, error: null });
        chain.then = (resolve: (value: unknown) => void) => resolve({ data: [], error: null });
        return chain;
    };
    const client = {
            auth: { getUser: async () => ({ data: { user: { id: "user-1" } }, error: null }) },
            from: (table: string) => {
                if (table !== "users") return query(null);
                const staff = h.mustChange === null ? null : { must_change_password: h.mustChange };
                return query({
                    id: "user-1", role: h.role, status: "active",
                    staff_profiles: staff && h.asArray ? [staff] : staff,
                });
            },
            // Only a rider is asked this; it may sign in. The trial is never over.
            rpc: async (name: string) => ({ data: name === "rider_may_sign_in", error: null }),
    };
    return { supabaseAdmin: client, supabaseUnscoped: client, platformTables: client };
});

import { AuthedRequest, requireAuth } from "../src/middleware/auth.middleware";
import type { Response } from "express";

async function signIn(originalUrl: string) {
    const next = vi.fn();
    const req = { headers: { authorization: "Bearer token" }, originalUrl } as unknown as AuthedRequest;
    await requireAuth(req, {} as Response, next);
    return next.mock.calls[0][0] as { status?: number; code?: string } | undefined;
}

beforeEach(() => {
    h.role = "admin";
    h.mustChange = true;
    h.asArray = false;
});

describe("one-time password gate", () => {
    it.each(["admin", "staff"])("blocks %s everywhere except the sign-in calls", async (role) => {
        h.role = role;
        expect(await signIn("/api/v1/vehicles?page=1")).toMatchObject({ status: 403, code: "PASSWORD_CHANGE_REQUIRED" });
        expect(await signIn("/api/v1/users")).toMatchObject({ code: "PASSWORD_CHANGE_REQUIRED" });
    });

    it("reads the flag whether the embed comes back as an object or an array", async () => {
        h.asArray = true;
        expect(await signIn("/api/v1/vehicles")).toMatchObject({ code: "PASSWORD_CHANGE_REQUIRED" });
    });

    it.each(["/api/v1/auth/session", "/api/v1/auth/complete-password-change", "/api/v1/auth/logout"])(
        "keeps %s open",
        async (url) => {
            expect(await signIn(url)).toBeUndefined();
        },
    );

    it.each(["/api/v1/authors", "/api/v1/users?next=/api/v1/auth/"])("does not open %s", async (url) => {
        expect(await signIn(url)).toMatchObject({ code: "PASSWORD_CHANGE_REQUIRED" });
    });

    it("lets an account that chose its own password through", async () => {
        h.mustChange = false;
        expect(await signIn("/api/v1/vehicles")).toBeUndefined();
    });

    it("never gates an account with no staff record, such as a rider", async () => {
        h.role = "rider";
        h.mustChange = null;
        expect(await signIn("/api/v1/vehicle-models")).toBeUndefined();
    });
});
