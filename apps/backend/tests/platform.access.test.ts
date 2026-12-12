// Who may call the Super Admin API.
import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";

const mocks = vi.hoisted(() => ({
    getUser: vi.fn(), rpc: vi.fn(), from: vi.fn(),
    createUser: vi.fn(), updateUserById: vi.fn(), deleteUser: vi.fn(),
}));

vi.mock("../src/config/supabase", () => {
    const client = {
        auth: {
            getUser: mocks.getUser,
            admin: { createUser: mocks.createUser, updateUserById: mocks.updateUserById, deleteUser: mocks.deleteUser },
        },
        rpc: mocks.rpc,
        from: mocks.from,
    };
    return { supabaseAdmin: client, supabaseUnscoped: client, platformTables: client };
});

import { app } from "../src/app";

const BASE = "/api/v1/platform";

/** The middleware reads claims only after getUser (mocked here) has accepted the token. */
const bearer = (claims: object) =>
    `Bearer x.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.y`;

const PASSWORD_ONLY = bearer({ aal: "aal1", amr: [{ method: "password" }] });
const SECOND_FACTOR = bearer({ aal: "aal2", amr: [{ method: "totp" }, { method: "password" }] });

const operator = { id: "11111111-1111-4111-8111-111111111111", email: "op@swapngo.test", full_name: "Op" };

function signedInAs(platformUser: typeof operator | null) {
    mocks.getUser.mockResolvedValue({ data: { user: { id: operator.id } }, error: null });
    mocks.rpc.mockImplementation(async (fn: string) => {
        if (fn === "platform_whoami") return { data: platformUser, error: null };
        if (fn === "platform_dashboard") return { data: { total_clients: 0 }, error: null };
        return { data: null, error: null };
    });
}

const calls = () => mocks.rpc.mock.calls.map(([fn]) => fn);

beforeEach(() => {
    vi.clearAllMocks();
    // The request error log writes through from(); it is not under test.
    mocks.from.mockReturnValue({ insert: async () => ({ error: null }) });
});

describe("Super Admin API access", () => {
    it("refuses a request with no token", async () => {
        const res = await request(app).get(`${BASE}/dashboard`);
        expect(res.status).toBe(401);
        expect(calls()).not.toContain("platform_dashboard");
    });

    it("refuses an invalid token", async () => {
        mocks.getUser.mockResolvedValue({ data: { user: null }, error: { status: 401, message: "bad" } });
        const res = await request(app).get(`${BASE}/dashboard`).set("Authorization", SECOND_FACTOR);
        expect(res.status).toBe(401);
    });

    it("refuses a signed-in person who is not a platform user, whatever their token says", async () => {
        signedInAs(null);
        const res = await request(app).get(`${BASE}/dashboard`)
            .set("Authorization", bearer({ aal: "aal2", user_role: "admin", role: "service_role" }));
        expect(res.status).toBe(403);
        expect(calls()).not.toContain("platform_dashboard");
    });

    it("requires the second factor for data, but not to find out who you are", async () => {
        signedInAs(operator);
        const data = await request(app).get(`${BASE}/dashboard`).set("Authorization", PASSWORD_ONLY);
        expect(data.status).toBe(403);
        expect(calls()).not.toContain("platform_dashboard");

        const me = await request(app).get(`${BASE}/me`).set("Authorization", PASSWORD_ONLY);
        expect(me.status).toBe(200);
        expect(me.body.mfa_required).toBe(true);
    });

    it("lets a platform user with a second factor in", async () => {
        signedInAs(operator);
        const res = await request(app).get(`${BASE}/dashboard`).set("Authorization", SECOND_FACTOR);
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ total_clients: 0 });
    });
});

describe("adding an administrator", () => {
    const url = `${BASE}/clients/22222222-2222-4222-8222-222222222222/admins`;
    const body = { admin_name: "New Admin", admin_email: "new@client.test" };

    it("is refused to a signed-in person who is not a platform user", async () => {
        signedInAs(null);
        const res = await request(app).post(url).set("Authorization", SECOND_FACTOR).send(body);
        expect(res.status).toBe(403);
        expect(calls()).not.toContain("platform_add_client_admin");
    });

    it("is refused without the second factor", async () => {
        signedInAs(operator);
        const res = await request(app).post(url).set("Authorization", PASSWORD_ONLY).send(body);
        expect(res.status).toBe(403);
        expect(calls()).not.toContain("platform_add_client_admin");
    });
});

describe("a client administrator's one-time password", () => {
    const tenant = "22222222-2222-4222-8222-222222222222";
    const person = "33333333-3333-4333-8333-333333333333";
    const resetUrl = `${BASE}/clients/${tenant}/admins/${person}/reset-password`;
    const addUrl = `${BASE}/clients/${tenant}/admins`;
    const body = { admin_name: "New Admin", admin_email: "new@client.test" };

    /** `login` is what platform_find_login answers: nobody, or an existing login. */
    function operatorWith(login: { id: string; confirmed: boolean } | null, resetError?: { code: string; message: string }) {
        mocks.getUser.mockResolvedValue({ data: { user: { id: operator.id } }, error: null });
        mocks.rpc.mockImplementation(async (fn: string) => {
            if (fn === "platform_whoami") return { data: operator, error: null };
            if (fn === "platform_find_login") return { data: login ? [login] : [], error: null };
            if (fn === "platform_reset_admin_password") {
                return resetError ? { data: null, error: resetError } : { data: "new@client.test", error: null };
            }
            return { data: null, error: null };
        });
        mocks.createUser.mockResolvedValue({ data: { user: { id: person } }, error: null });
        mocks.updateUserById.mockResolvedValue({ data: {}, error: null });
        mocks.deleteUser.mockResolvedValue({ data: {}, error: null });
    }

    it("gives a new administrator a one-time password and no email", async () => {
        operatorWith(null);
        const res = await request(app).post(addUrl).set("Authorization", SECOND_FACTOR).send(body);
        expect(res.status).toBe(201);
        expect(res.body.temporary_password).toMatch(/^[A-Za-z0-9]{12}$/);
        expect(mocks.createUser).toHaveBeenCalledWith(expect.objectContaining({
            email: "new@client.test", email_confirm: true, password: res.body.temporary_password,
        }));
        expect(calls()).toContain("platform_activate_admin");
    });

    it("leaves an existing login's password alone", async () => {
        operatorWith({ id: person, confirmed: true });
        const res = await request(app).post(addUrl).set("Authorization", SECOND_FACTOR).send(body);
        expect(res.status).toBe(201);
        expect(res.body.temporary_password).toBeNull();
        expect(mocks.createUser).not.toHaveBeenCalled();
        expect(mocks.updateUserById).not.toHaveBeenCalled();
    });

    it("removes the new login again when the client cannot be recorded", async () => {
        operatorWith(null);
        mocks.rpc.mockImplementation(async (fn: string) => {
            if (fn === "platform_whoami") return { data: operator, error: null };
            if (fn === "platform_find_login") return { data: [], error: null };
            if (fn === "platform_add_client_admin") return { data: null, error: { code: "23514", message: "Nope." } };
            return { data: null, error: null };
        });
        const res = await request(app).post(addUrl).set("Authorization", SECOND_FACTOR).send(body);
        expect(res.status).toBe(422);
        expect(mocks.deleteUser).toHaveBeenCalledWith(person);
    });

    it("issues a new password for that client's administrator", async () => {
        operatorWith(null);
        const res = await request(app).post(resetUrl).set("Authorization", SECOND_FACTOR);
        expect(res.status).toBe(200);
        expect(res.body.email).toBe("new@client.test");
        expect(res.body.temporary_password).toMatch(/^[A-Za-z0-9]{12}$/);
        expect(mocks.updateUserById).toHaveBeenCalledWith(person, { password: res.body.temporary_password });
    });

    it("changes nothing when the database refuses the reset", async () => {
        operatorWith(null, { code: "23514", message: "That person also belongs to another client." });
        const res = await request(app).post(resetUrl).set("Authorization", SECOND_FACTOR);
        expect(res.status).toBe(422);
        expect(res.body.error.message).toMatch(/another client/);
        expect(mocks.updateUserById).not.toHaveBeenCalled();
    });

    it("is refused to a signed-in person who is not a platform user", async () => {
        signedInAs(null);
        const res = await request(app).post(resetUrl).set("Authorization", SECOND_FACTOR);
        expect(res.status).toBe(403);
        expect(calls()).not.toContain("platform_reset_admin_password");
        expect(mocks.updateUserById).not.toHaveBeenCalled();
    });

    it("is refused without the second factor", async () => {
        signedInAs(operator);
        const res = await request(app).post(resetUrl).set("Authorization", PASSWORD_ONLY);
        expect(res.status).toBe(403);
        expect(mocks.updateUserById).not.toHaveBeenCalled();
    });
});
