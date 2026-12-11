// Trials and upgrade payments belong to one client
// (20261214100000_client_trial_and_upgrade.sql).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildDatabase } from "./support/database.mjs";

let db;
let operator;
let first;
let second;

const one = async (sql, params) => (await db.query(sql, params)).rows[0];

async function signUp(email) {
    const row = await one("insert into auth.users (email, raw_user_meta_data) values ($1, '{}') returning id", [email]);
    return row.id;
}

async function giveRole(user, role) {
    await db.query(
        `insert into staff_profiles (user_id, staff_code) values ($1::uuid, 'T-' || left($1::uuid::text, 8))
         on conflict (user_id) do nothing`,
        [user],
    );
    await db.query("update public.users set role = $2 where id = $1", [user, role]);
}

async function createClient(slug) {
    const admin = await signUp(`admin@${slug}.test`);
    const client = {
        name: slug, slug, contact_email: `ops@${slug}.test`, plan_key: "basic",
        status: "trial", trial_ends_on: "2999-01-01",
    };
    const { id } = await one("select platform_create_client($1, $2, $3, $4) as id", [
        operator, client, admin, `admin@${slug}.test`,
    ]);
    await db.query("select platform_accept_invitations($1)", [admin]);
    // Only the first client's administrators get the role by themselves.
    await giveRole(admin, "admin");
    return { id, admin };
}

const endTrial = (client) => db.query("update tenants set trial_ends_on = business_today() - 1 where id = $1", [client.id]);
const over = async (user) => (await one("select staff_trial_over($1) as over", [user])).over;
const view = async (user) => (await one("select client_subscription($1) as v", [user])).v;
const submit = (user, { reference = "UTR1", receipt = null, amount = 1000 } = {}) =>
    one("select submit_upgrade_payment($1, 'premium', 10, $2, $3, $4) as id", [user, amount, reference, receipt]);
const decide = (request, approve, reason = null) =>
    db.query("select platform_decide_upgrade($1, $2, $3, $4)", [operator, request, approve, reason]);
const tenant = (client) => one("select status, trial_ends_on from tenants where id = $1", [client.id]);

beforeAll(async () => {
    db = await buildDatabase();
    operator = await signUp("operator@swapngo.test");
    await db.query("select platform_grant_access('operator@swapngo.test', 'Operator')");
    first = await createClient("alpha-ev");
    second = await createClient("beta-ev");
    await db.query("update saas_plans set price_per_vehicle = 100 where key = 'premium'");
});

afterAll(async () => {
    await db?.close();
});

describe("access rules", () => {
    it("protects upgrade payments by client", async () => {
        const info = await one(
            `select c.relrowsecurity as rls,
                    has_table_privilege('authenticated', c.oid, 'select') as readable,
                    (select qual from pg_policies p where p.tablename = 'saas_upgrade_requests') as policy,
                    exists (select 1 from pg_index i
                              join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
                             where i.indrelid = c.oid and a.attname = 'tenant_id') as indexed
               from pg_class c where c.oid = 'public.saas_upgrade_requests'::regclass`,
        );
        expect(info).toMatchObject({ rls: true, readable: false, indexed: true });
        expect(info.policy).toContain("current_tenant()");
    });

    it("lets no browser role call the new functions", async () => {
        const { rows } = await db.query(
            `select p.proname,
                    has_function_privilege('authenticated', p.oid, 'execute') as signed_in,
                    has_function_privilege('anon', p.oid, 'execute') as anon
               from pg_proc p
              where p.proname in ('client_trial_over','staff_trial_over','client_subscription',
                    'submit_upgrade_payment','platform_get_payment_settings','platform_save_payment_settings',
                    'platform_set_payment_qr','platform_list_upgrade_requests','platform_decide_upgrade',
                    'platform_set_client_status')`,
        );
        expect(rows).toHaveLength(10);
        for (const row of rows) expect(row, row.proname).toMatchObject({ signed_in: false, anon: false });
    });
});

describe("trial", () => {
    it("blocks only the client whose trial has ended", async () => {
        expect(await over(first.admin)).toBe(false);
        await endTrial(first);
        expect(await over(first.admin)).toBe(true);
        expect(await over(second.admin)).toBe(false);
        expect((await view(first.admin)).blocked).toBe(true);
        expect(await view(second.admin)).toMatchObject({ client_name: "beta-ev", blocked: false });
    });

    it("keeps the trial open on its last day", async () => {
        await db.query("update tenants set trial_ends_on = business_today() where id = $1", [first.id]);
        expect(await view(first.admin)).toMatchObject({ blocked: false, days_left: 0 });
        await endTrial(first);
    });

    it("stays blocked after being suspended and reactivated", async () => {
        await db.query("select platform_set_client_status($1, $2, true, 'late')", [operator, first.id]);
        expect(await over(first.admin)).toBe(true);
        await db.query("select platform_set_client_status($1, $2, false, null)", [operator, first.id]);
        expect((await tenant(first)).status).toBe("trial");
        expect(await over(first.admin)).toBe(true);
    });
});

describe("upgrade payments", () => {
    it("needs a reference or a receipt, and a receipt in the client's own folder", async () => {
        await expect(submit(first.admin, { reference: " " })).rejects.toThrow(/reference or attach/);
        await expect(submit(first.admin, { receipt: `clients/${second.id}/receipts/a.png` }))
            .rejects.toThrow(/outside this client/);
    });

    it("is sent by an administrator only", async () => {
        const staff = await signUp("staff@alpha.test");
        await giveRole(staff, "staff");
        await expect(submit(staff)).rejects.toThrow(/Only an administrator/);
    });

    it("shows a client only its own payment, and allows one at a time", async () => {
        await submit(first.admin);
        await expect(submit(first.admin)).rejects.toThrow(/already waiting/);
        expect((await view(first.admin)).request).toMatchObject({ status: "pending", amount: 1000 });
        expect((await view(second.admin)).request).toBeNull();
        expect(await over(first.admin)).toBe(true);
    });

    it("stays blocked when rejected, and says why", async () => {
        const { id } = await one("select id from saas_upgrade_requests where status = 'pending'");
        await expect(decide(id, false, "")).rejects.toThrow(/reason/);
        await decide(id, false, "Money not received");
        expect(await over(first.admin)).toBe(true);
        expect((await view(first.admin)).request).toMatchObject({
            status: "rejected", reject_reason: "Money not received",
        });
    });

    it("opens the app again once approved, on the chosen plan", async () => {
        const { id } = await submit(first.admin, { reference: "UTR2" });
        await decide(id, true);
        await expect(decide(id, true)).rejects.toThrow(/already been decided/);
        expect(await over(first.admin)).toBe(false);
        expect(await tenant(first)).toMatchObject({ status: "active", trial_ends_on: null });
        expect(await view(first.admin)).toMatchObject({ plan_key: "premium", vehicle_count: 10 });
        const invoice = await one("select status, amount, payment_reference from saas_invoices where tenant_id = $1", [first.id]);
        expect(invoice).toMatchObject({ status: "paid", payment_reference: "UTR2" });
        expect(Number(invoice.amount)).toBe(1000);
        expect(await tenant(second)).toMatchObject({ status: "trial" });
    });

    it("is decided only by a platform user", async () => {
        const { id } = await submit(second.admin);
        await expect(db.query("select platform_decide_upgrade($1, $2, true, null)", [second.admin, id]))
            .rejects.toThrow(/Not a platform user/);
        expect((await one("select status from saas_upgrade_requests where id = $1", [id])).status).toBe("pending");
    });
});
