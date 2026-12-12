// Admins are added only from the Super Admin panel; there is no public sign-up.
import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";

const mocks = vi.hoisted(() => ({
    createUser: vi.fn(),
    deleteUser: vi.fn(),
    rpc: vi.fn(),
    from: vi.fn(),
}));

vi.mock("../src/config/supabase", () => {
    const client = {
        auth: { admin: { createUser: mocks.createUser, deleteUser: mocks.deleteUser } },
        rpc: mocks.rpc,
        from: mocks.from,
    };
    return { supabaseAdmin: client, supabaseUnscoped: client, platformTables: client };
});

import { app } from "../src/app";
import { createUser } from "../src/modules/users/users.service";

const actor = { id: "11111111-1111-4111-8111-111111111111", role: "admin", isAdmin: true } as never;

const input = {
    full_name: "Asha Rao",
    email: "asha@client.test",
    phone: "+919999900001",
    role: "staff" as const,
    account_status: "active" as const,
};

/** A query builder that finds nothing, whatever is chained on it. */
function noRows() {
    const builder: Record<string, unknown> = {};
    for (const method of ["select", "insert", "update", "eq", "or", "ilike", "limit", "in", "neq", "is", "not", "order", "range"]) {
        builder[method] = () => builder;
    }
    builder.maybeSingle = async () => ({ data: null, error: null });
    builder.then = (resolve: (v: unknown) => unknown) => resolve({ data: [], error: null, count: 0 });
    return builder;
}

beforeEach(() => {
    vi.clearAllMocks();
    mocks.from.mockImplementation(noRows);
    mocks.createUser.mockResolvedValue({ data: { user: { id: "33333333-3333-4333-8333-333333333333" } }, error: null });
    mocks.deleteUser.mockResolvedValue({ error: null });
});

describe("account rules", () => {
    it("never creates an administrator from a client's console", async () => {
        await expect(createUser({ ...input, role: "admin" } as never, actor)).rejects.toMatchObject({ status: 403 });
        expect(mocks.createUser).not.toHaveBeenCalled();
    });

    it("creates a staff login with no phone and no role, and removes it if it cannot be made staff", async () => {
        mocks.rpc.mockResolvedValue({ data: null, error: new Error("refused") });

        await expect(createUser(input as never, actor)).rejects.toThrow("refused");

        const [created] = mocks.createUser.mock.calls[0];
        expect(created.email).toBe(input.email);
        expect(created).not.toHaveProperty("phone");
        expect(created.user_metadata).toEqual({ full_name: input.full_name });
        expect(mocks.rpc).toHaveBeenCalledWith("make_staff_account", {
            p_user: "33333333-3333-4333-8333-333333333333",
        });
        expect(mocks.deleteUser).toHaveBeenCalledWith("33333333-3333-4333-8333-333333333333");
    });

    it("puts a rider's mobile number on the login and links them to the adder's client", async () => {
        mocks.rpc.mockResolvedValue({ data: null, error: new Error("stop here") });

        await expect(createUser({ ...input, role: "rider", phone: "9999900001" } as never, actor))
            .rejects.toThrow("stop here");

        expect(mocks.createUser.mock.calls[0][0]).toMatchObject({ phone: "+919999900001", phone_confirm: true });
        // The client comes from who is adding, never from the request.
        expect(mocks.rpc).toHaveBeenCalledWith("add_client_rider", {
            p_actor: "11111111-1111-4111-8111-111111111111",
            p_user: "33333333-3333-4333-8333-333333333333",
            p_email: input.email,
        });
        expect(mocks.deleteUser).toHaveBeenCalled();
    });

    it("has no public sign-up", async () => {
        const res = await request(app).post("/api/v1/auth/signup").send(input);
        expect(res.status).toBeGreaterThanOrEqual(400);
        expect(mocks.createUser).not.toHaveBeenCalled();
    });
});
