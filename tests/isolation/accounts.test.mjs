// Who can become what (20261211100000_account_creation_rules.sql).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildDatabase } from "./support/database.mjs";

let db;

const one = async (sql, params) => (await db.query(sql, params)).rows[0];

/** A new auth user, as Supabase Auth would insert it. */
async function signUp({ phone = null, email = null, meta = {} }) {
    const row = await one(
        "insert into auth.users (phone, email, raw_user_meta_data) values ($1, $2, $3) returning id",
        [phone, email, meta],
    );
    return row.id;
}

const account = (id) =>
    one(
        `select u.role::text as role, u.phone,
                exists (select 1 from rider_profiles r where r.user_id = u.id) as rider_profile,
                exists (select 1 from staff_profiles s where s.user_id = u.id) as staff_profile
           from users u where u.id = $1`,
        [id],
    );

/** Runs `work` as the role the API and its keys connect with. */
async function as(role, work) {
    await db.exec(`set role ${role}`);
    try {
        return await work();
    } finally {
        await db.exec("reset role");
    }
}

beforeAll(async () => {
    db = await buildDatabase();
});

afterAll(async () => {
    await db?.close();
});

describe("public sign-up", () => {
    it.each([
        ["a phone sign-up asking to be admin", { phone: "919999900001", meta: { role: "admin" } }],
        ["a phone sign-up asking to be staff", { phone: "919999900002", meta: { role: "staff", staff_code: "X" } }],
        ["an email sign-up asking to be admin", { email: "a@x.test", meta: { role: "admin" } }],
        ["an ordinary rider", { phone: "919999900003" }],
    ])("%s is only a rider", async (_name, input) => {
        const id = await signUp(input);
        expect(await account(id)).toMatchObject({ role: "rider", rider_profile: true, staff_profile: false });
    });

    it("lets a rider change the phone number they sign in with", async () => {
        const id = await signUp({ phone: "919999900004" });
        await db.query("update auth.users set phone = '919999900005' where id = $1", [id]);
        expect((await one("select phone from auth.users where id = $1", [id])).phone).toBe("919999900005");
    });

    it("still rejects a phone number that is not an Indian mobile", async () => {
        await expect(signUp({ phone: "9600099904" })).rejects.toThrow(/valid 10-digit/);
    });
});

describe("staff and administrators", () => {
    it("the API can make a new login staff", async () => {
        const id = await signUp({ email: "staff@x.test" });
        await as("service_role", () => db.query("select make_staff_account($1)", [id]));
        expect(await account(id)).toMatchObject({ role: "staff", rider_profile: false, staff_profile: true });
    });

    it("a staff login cannot gain a phone number", async () => {
        const id = await signUp({ email: "nophone@x.test" });
        await db.query("select make_staff_account($1)", [id]);
        await expect(db.query("update auth.users set phone = '919999900006' where id = $1", [id])).rejects.toThrow(
            /Only riders/,
        );
    });

    it("no browser role can make anyone staff", async () => {
        const id = await signUp({ email: "other@x.test" });
        for (const role of ["anon", "authenticated"]) {
            await expect(as(role, () => db.query("select make_staff_account($1)", [id]))).rejects.toThrow(
                /permission denied/,
            );
        }
    });

    it("the API cannot make anyone an administrator, even by writing the table", async () => {
        const id = await signUp({ email: "climber@x.test" });
        await as("service_role", () => db.query("select make_staff_account($1)", [id]));
        await expect(
            as("service_role", () => db.query("update users set role = 'admin' where id = $1", [id])),
        ).rejects.toThrow(/Super Admin panel/);
        expect((await account(id)).role).toBe("staff");
    });

    it("a database operator can still set up the first administrator", async () => {
        const id = await signUp({ email: "first@x.test" });
        await db.exec("begin");
        await db.query("insert into staff_profiles (user_id, staff_code) values ($1, 'ADMIN-1')", [id]);
        await db.query("delete from rider_profiles where user_id = $1", [id]);
        await db.query("update users set role = 'admin' where id = $1", [id]);
        await db.exec("commit");
        expect((await account(id)).role).toBe("admin");
    });

    it("does not turn an administrator into staff", async () => {
        const { id } = await one("select id from users where role = 'admin' limit 1");
        await expect(db.query("select make_staff_account($1)", [id])).rejects.toThrow(/cannot be made staff/);
        expect((await account(id)).role).toBe("admin");
    });
});
