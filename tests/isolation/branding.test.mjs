// Who sees a client's branding and who gets into the admin app
// (20261212100000_client_branding_and_admin_access.sql).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildDatabase } from "./support/database.mjs";

let db;
let operator;
let first; // { id, admin }
let second;
let staff;
let rider;

const one = async (sql, params) => (await db.query(sql, params)).rows[0];

async function signUp(email, phone = null) {
    const row = await one(
        "insert into auth.users (email, phone, raw_user_meta_data) values ($1, $2, '{}') returning id",
        [email, phone],
    );
    return row.id;
}

/** Runs `work` as a database role carrying the given token claims. */
async function as(role, claims, work) {
    await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify(claims)]);
    await db.exec(`set role ${role}`);
    try {
        return await work();
    } finally {
        await db.exec("reset role");
        await db.query("select set_config('request.jwt.claims', '', false)");
    }
}

async function createClient(slug, name, color) {
    const admin = await signUp(`admin@${slug}.test`);
    const client = { name, slug, primary_color: color, contact_email: `ops@${slug}.test`, plan_key: "basic" };
    const { id } = await one("select platform_create_client($1, $2, $3, $4) as id", [
        operator, client, admin, `admin@${slug}.test`,
    ]);
    return { id, admin };
}

// As the platform API does it, with the service role.
const accept = (user) =>
    as("service_role", {}, () => db.query("select platform_accept_invitations($1)", [user]));
const roleOf = async (user) => (await one("select role::text as role from users where id = $1", [user])).role;
const brandingFor = (user) =>
    as("authenticated", { sub: user }, async () => (await db.query("select * from my_client_branding()")).rows);

beforeAll(async () => {
    db = await buildDatabase();
    operator = await signUp("operator@swapngo.test");
    await db.query("select platform_grant_access('operator@swapngo.test', 'Operator')");
    first = await createClient("alpha-ev", "Alpha EV", "#0a7d33");
    second = await createClient("beta-ev", "Beta EV", "#aa0000");
    rider = await signUp(null, "919999900001");
    staff = await signUp("staff@alpha-ev.test");
    await db.query("select make_staff_account($1)", [staff]);
});

afterAll(async () => {
    await db?.close();
});

describe("admin app access", () => {
    it("waits for the invitation to be accepted", async () => {
        expect(await roleOf(first.admin)).toBe("rider");
        expect(await brandingFor(first.admin)).toEqual([]);
    });

    it("makes the first client's administrator an admin when they accept", async () => {
        await accept(first.admin);
        expect(await roleOf(first.admin)).toBe("admin");
        // They start on the one-time password Super Admin gave them, so the admin
        // app makes them choose their own at the first sign-in.
        expect(
            (await one("select must_change_password as must from staff_profiles where user_id = $1", [first.admin])).must,
        ).toBe(true);
    });

    it("makes another client's administrator an admin too, and shows their own client", async () => {
        await accept(second.admin);
        expect(await roleOf(second.admin)).toBe("admin");
        expect(await brandingFor(second.admin)).toEqual([
            { name: "Beta EV", logo_path: null, icon_path: null, primary_color: "#aa0000" },
        ]);
    });
});

describe("branding", () => {
    it("gives the first client's admin and staff that client only", async () => {
        const alpha = [{ name: "Alpha EV", logo_path: null, icon_path: null, primary_color: "#0a7d33" }];
        expect(await brandingFor(first.admin)).toEqual(alpha);
        expect(await brandingFor(staff)).toEqual(alpha);
    });

    it("follows a change made in Super Admin", async () => {
        await db.query("select platform_update_client($1, $2, $3)", [
            operator, first.id, { name: "Alpha Mobility", primary_color: "#123456" },
        ]);
        expect(await brandingFor(first.admin)).toMatchObject([
            { name: "Alpha Mobility", primary_color: "#123456" },
        ]);
    });

    it("gives a rider nothing", async () => {
        expect(await brandingFor(rider)).toEqual([]);
    });

    it("cannot be called without signing in", async () => {
        await expect(as("anon", {}, () => db.query("select * from my_client_branding()"))).rejects.toThrow(
            /permission denied/,
        );
    });
});
