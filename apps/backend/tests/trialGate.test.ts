import { beforeEach, describe, expect, it, vi } from "vitest";

/** After a client's trial ends its staff can only sign in and pay. */
const h = vi.hoisted(() => ({
    role: "admin" as string,
    trialOver: true,
    rpc: vi.fn(),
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
            from: (table: string) =>
                query(table === "users" ? { id: "user-1", role: h.role, status: "active" } : null),
            rpc: (name: string, args: unknown) => h.rpc(name, args),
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
    h.trialOver = true;
    h.rpc.mockReset();
    h.rpc.mockImplementation(async (name: string) => ({
        data: name === "staff_trial_over" ? h.trialOver : true,
        error: null,
    }));
});

describe("trial gate", () => {
    it.each(["admin", "staff"])("blocks %s once the trial has ended", async (role) => {
        h.role = role;
        expect(await signIn("/api/v1/vehicles?page=1")).toMatchObject({ status: 403, code: "TRIAL_ENDED" });
    });

    it.each(["/api/v1/auth/session", "/api/v1/subscription", "/api/v1/subscription/payments"])(
        "keeps %s open",
        async (url) => {
            expect(await signIn(url)).toBeUndefined();
        },
    );

    it.each(["/api/v1/subscriptions", "/api/v1/users?next=/api/v1/auth/"])("does not open %s", async (url) => {
        expect(await signIn(url)).toMatchObject({ code: "TRIAL_ENDED" });
    });

    it("lets staff through while the trial runs", async () => {
        h.trialOver = false;
        expect(await signIn("/api/v1/vehicles")).toBeUndefined();
    });

    it("never checks riders", async () => {
        h.role = "rider";
        expect(await signIn("/api/v1/vehicle-models")).toBeUndefined();
        expect(h.rpc).not.toHaveBeenCalledWith("staff_trial_over", expect.anything());
    });
});
