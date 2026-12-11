// Who may call the Super Admin API.
import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";

const mocks = vi.hoisted(() => ({ getUser: vi.fn(), rpc: vi.fn(), from: vi.fn() }));

vi.mock("../src/config/supabase", () => ({
    supabaseAdmin: {
        auth: { getUser: mocks.getUser },
        rpc: mocks.rpc,
        from: mocks.from,
    },
}));

import { app } from "../src/app";

const BASE = "/api/v1/platform";

/** The middleware reads claims only after getUser (mocked here) has accepted the token. */
const bearer = (claims: object) =>
    `Bearer x.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.y`;

const PASSWORD_ONLY = bearer({ aal: "aal1", amr: [{ method: "password" }] });
const SECOND_FACTOR = bearer({ aal: "aal2", amr: [{ method: "totp" }, { method: "password" }] });
const EMAIL_LINK = bearer({ aal: "aal1", amr: [{ method: "otp" }] });

const operator = { id: "11111111-1111-4111-8111-111111111111", email: "op@swapngo.test", full_name: "Op" };

function signedInAs(platformUser: typeof operator | null) {
    mocks.getUser.mockResolvedValue({ data: { user: { id: operator.id } }, error: null });
    mocks.rpc.mockImplementation(async (fn: string) => {
        if (fn === "platform_whoami") return { data: platformUser, error: null };
        if (fn === "platform_dashboard") return { data: { total_clients: 0 }, error: null };
        if (fn === "platform_accept_invitations") return { data: 1, error: null };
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

    it("accepts an invitation only from the emailed link, never a password sign-in", async () => {
        signedInAs(null);
        const byPassword = await request(app).post(`${BASE}/invitations/accept`).set("Authorization", PASSWORD_ONLY);
        expect(byPassword.status).toBe(403);
        expect(calls()).not.toContain("platform_accept_invitations");

        const byLink = await request(app).post(`${BASE}/invitations/accept`).set("Authorization", EMAIL_LINK);
        expect(byLink.status).toBe(200);
        expect(mocks.rpc).toHaveBeenCalledWith("platform_accept_invitations", { p_user: operator.id });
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
