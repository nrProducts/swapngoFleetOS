// Every table that holds a client's data carries tenant_id and stamps it from
// the owner (20261216110000_tenant_id_on_every_client_table.sql).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildDatabase } from "./support/database.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
let db;
let operator;
let alpha; // { id, admin }
let beta;
let alphaRider;
let betaRider;
let betaStaff;

const one = async (sql, params) => (await db.query(sql, params)).rows[0];
const all = async (sql, params) => (await db.query(sql, params)).rows;

async function signUp(email, phone = null) {
    const row = await one(
        "insert into auth.users (email, phone, raw_user_meta_data) values ($1, $2, '{}') returning id",
        [email, phone],
    );
    return row.id;
}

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

async function createClient(slug) {
    const admin = await signUp(`admin@${slug}.test`);
    const client = { name: slug, slug, contact_email: `ops@${slug}.test`, plan_key: "basic" };
    const { id } = await one("select platform_create_client($1, $2, $3, $4) as id", [
        operator, client, admin, `admin@${slug}.test`,
    ]);
    await db.query("select platform_accept_invitations($1)", [admin]);
    return { id, admin };
}

// Tables shared by every client. Anything else in `public` must carry tenant_id.
const SHARED = new Set([
    "features", "modules", "permissions", "permission_profiles", "permission_profile_permissions",
    "role_permissions", "notification_types", "notification_events", "plan_features", "users",
    "saas_plans", "payment_webhook_events",  "referral_identity_marks",
    "retention_policies", "retention_runs", "telematics_manual_runs",
    "swap_stations", "swap_station_qis_ids",
    "platform_users", "platform_payment_settings", "tenants",
]);

beforeAll(async () => {
    db = await buildDatabase();
    operator = await signUp("operator@swapngo.test");
    await db.query("select platform_grant_access('operator@swapngo.test', 'Operator')");
    alpha = await createClient("alpha-ev");
    beta = await createClient("beta-ev");

    alphaRider = await signUp(null, "919999900001");
    betaRider = await signUp(null, "919999900002");
    await db.query("select add_client_rider($1, $2, 'a@x.test')", [alpha.admin, alphaRider]);
    await db.query("select add_client_rider($1, $2, 'b@x.test')", [beta.admin, betaRider]);

    betaStaff = await signUp("staff@beta-ev.test");
    await db.query("select make_staff_account($1)", [betaStaff]);
    await db.query("select add_client_staff($1, $2)", [beta.admin, betaStaff]);
});

afterAll(async () => {
    await db?.close();
});

describe("every table has a client", () => {
    it("carries tenant_id unless it is shared by every client", async () => {
        const rows = await all(`
            select c.relname as tbl,
                   exists (select 1 from pg_attribute a
                            where a.attrelid = c.oid and a.attname = 'tenant_id' and not a.attisdropped) as has
              from pg_class c join pg_namespace n on n.oid = c.relnamespace
             where n.nspname = 'public' and c.relkind = 'r'`);
        const missing = rows.filter((r) => !r.has && !SHARED.has(r.tbl) && !r.tbl.startsWith("saas_")
            && !r.tbl.startsWith("platform_")).map((r) => r.tbl);
        expect(missing).toEqual([]);
    });

    it("has an index that starts with tenant_id and a row-level policy on each", async () => {
        const rows = await all(`
            select c.relname as tbl,
                   exists (select 1 from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
                            where i.indrelid = c.oid and a.attname = 'tenant_id') as indexed,
                   c.relrowsecurity as rls,
                   exists (select 1 from pg_policy p where p.polrelid = c.oid and p.polpermissive = false
                              and pg_get_expr(p.polqual, p.polrelid) like '%current_tenant%') as policy
              from pg_class c join pg_namespace n on n.oid = c.relnamespace
             where n.nspname = 'public' and c.relkind = 'r'
               and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'tenant_id' and not a.attisdropped)
               and c.relname not in ('tenants')`);
        expect(rows.length).toBeGreaterThan(60);
        expect(rows.filter((r) => !r.indexed).map((r) => r.tbl)).toEqual([]);
        expect(rows.filter((r) => !r.rls).map((r) => r.tbl)).toEqual([]);
        // The platform's own tables are reached only through functions.
        const unguarded = rows.filter((r) => !r.policy).map((r) => r.tbl)
            .filter((t) => !t.startsWith("saas_") && !t.startsWith("platform_") && !t.startsWith("tenant_")
                && !t.startsWith("client_") && !["hubs", "vehicles", "vehicle_models", "job_cards",
                    "parts", "part_movements", "payment_claims"].includes(t));
        expect(unguarded).toEqual([]);
    });
});

describe("new rows take their owner's client", () => {
    it("moves a rider's profile into the client that adds them", async () => {
        expect((await one("select tenant_id from rider_profiles where user_id = $1", [alphaRider])).tenant_id).toBe(alpha.id);
        expect((await one("select tenant_id from rider_profiles where user_id = $1", [betaRider])).tenant_id).toBe(beta.id);
    });

    it("stamps a rider's own records with the rider's client", async () => {
        await db.query(
            "insert into user_addresses (user_id, line_1, city, state, postal_code) values ($1, 'x', 'c', 's', '600001')",
            [betaRider]);
        const ticket = await one("insert into support_tickets (user_id, subject) values ($1, 'help') returning id, tenant_id", [betaRider]);
        expect(ticket.tenant_id).toBe(beta.id);
        expect((await one("select tenant_id from user_addresses where user_id = $1", [betaRider])).tenant_id).toBe(beta.id);
    });

    it("stamps a child row with its parent's client", async () => {
        const ticket = await one("insert into support_tickets (user_id, subject) values ($1, 'again') returning id", [alphaRider]);
        const msg = await one(
            "insert into support_ticket_messages (support_ticket_id, body) values ($1, 'hi') returning tenant_id", [ticket.id]);
        expect(msg.tenant_id).toBe(alpha.id);
    });

    it("gives staff added by an administrator that administrator's client", async () => {
        expect((await one("select tenant_id from staff_profiles where user_id = $1", [betaStaff])).tenant_id).toBe(beta.id);
        const day = await one(
            "insert into attendance_records (user_id, work_date) values ($1, '2026-12-01') returning tenant_id", [betaStaff]);
        expect(day.tenant_id).toBe(beta.id);
    });

    it("gives an administrator's own staff record their client, not the first", async () => {
        expect((await one("select tenant_id from staff_profiles where user_id = $1", [beta.admin])).tenant_id).toBe(beta.id);
    });

    it("refuses a row that names another client than its owner's", async () => {
        await expect(db.query(
            "insert into user_addresses (user_id, tenant_id, line_1, city, state, postal_code) values ($1, $2, 'x', 'c', 's', '1')",
            [betaRider, alpha.id])).rejects.toThrow(/belongs to another client/);
    });

    it("takes the first client for a setting nobody owns", async () => {
        const row = await one("insert into holidays (name, holiday_date) values ('Pongal', '2027-01-15') returning tenant_id");
        expect(row.tenant_id).toBe(alpha.id);
    });

    it("lets each client have its own copy of a one-per-client rule", async () => {
        await db.query("insert into holidays (tenant_id, name, holiday_date) values ($1, 'Pongal', '2027-01-15')", [beta.id]);
        await expect(db.query("insert into holidays (tenant_id, name, holiday_date) values ($1, 'Again', '2027-01-15')", [beta.id]))
            .rejects.toThrow(/duplicate key|unique/);
    });
});

describe("a token that names a client sees only that client's rows", () => {
    const addresses = (claims, role = "authenticated") =>
        as(role, claims, async () => (await db.query("select user_id from user_addresses")).rows);

    it("changes nothing for a token that names no client", async () => {
        const rows = await addresses({ sub: betaRider });
        expect(rows.map((r) => r.user_id)).toEqual([betaRider]);
    });

    it("shows a rider their own rows when the token names their client", async () => {
        const rows = await addresses({ sub: betaRider, tenant_id: beta.id });
        expect(rows.map((r) => r.user_id)).toEqual([betaRider]);
    });

    it("hides them when the token names another client", async () => {
        expect(await addresses({ sub: betaRider, tenant_id: alpha.id })).toEqual([]);
    });
});

describe("people belong to a client", () => {
    const tenantOf = async (user) => (await one("select tenant_id from users where id = $1", [user])).tenant_id;

    it("puts a rider in the client that adds them, and leaves an unadded login in none", async () => {
        expect(await tenantOf(alphaRider)).toBe(alpha.id);
        expect(await tenantOf(betaRider)).toBe(beta.id);
        const stranger = await signUp(null, "919999900099");
        expect(await tenantOf(stranger)).toBeNull();
    });

    it("puts an administrator and their staff in their own client", async () => {
        expect(await tenantOf(beta.admin)).toBe(beta.id);
        expect(await tenantOf(betaStaff)).toBe(beta.id);
    });

    it("keeps the Super Admin team out of every client", async () => {
        expect(await tenantOf(operator)).toBeNull();
    });
});

describe("views expose the client", () => {
    it.each([
        "v_current_consents", "v_invoice_balances", "v_ledger_postings", "v_ledger_unbalanced",
        "v_razorpay_unsettled", "v_rental_current_vehicle", "v_subscription_current_period", "v_vehicle_availability",
    ])("%s has tenant_id", async (view) => {
        const col = await one(
            "select 1 as ok from information_schema.columns where table_schema = 'public' and table_name = $1 and column_name = 'tenant_id'",
            [view]);
        expect(col?.ok).toBe(1);
    });
});

describe("the list of scoped tables matches the database", () => {
    it("names exactly the tables and views that carry tenant_id", async () => {
        const source = fs.readFileSync(
            path.resolve(here, "../../apps/backend/src/config/tenantTables.ts"), "utf8");
        const names = (block) => [...block.matchAll(/"([a-z_0-9]+)"/g)].map((m) => m[1]);
        const tables = names(source.split("TENANT_TABLES")[1].split("];")[0].split("= [")[1]);
        const views = names(source.split("TENANT_VIEWS")[1].split("];")[0].split("= [")[1]);

        const inDb = (await all(`
            select c.relname as n
              from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
             where ns.nspname = 'public' and c.relkind in ('r', 'v')
               and exists (select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'tenant_id' and not a.attisdropped)
               and c.relname not like 'saas\\_%' and c.relname not like 'platform\\_%'
               and c.relname not like 'tenant\\_%' and c.relname <> 'tenants'`)).map((r) => r.n).sort();
        expect([...tables, ...views].sort()).toEqual(inDb);
    });
});

describe("invoice numbering is one run per client", () => {
    it("gives every client its own payment-request series; the first keeps its original code", async () => {
        const rows = await all(
            "select tenant_id, code, prefix from invoice_series where document_type = 'bill' and is_active order by created_at");
        const a = rows.filter((r) => r.tenant_id === alpha.id);
        const b = rows.filter((r) => r.tenant_id === beta.id);
        expect(a).toHaveLength(1);
        expect(b).toHaveLength(1);
        expect(a[0].code).toMatch(/^SNG-FY\d{4}$/);
        expect(b[0].code).toMatch(/^SNG-FY\d{4}-[0-9A-F]{6}$/);
        expect(b[0].prefix).toMatch(/^SNG\/\d{4}\/[0-9A-F]{6}\/$/);
        expect(a[0].code).not.toBe(b[0].code);
    });

    it("numbers tax documents gap-free inside each client, from one", async () => {
        const first = async (t) => one("select * from next_tax_document_number('tax_invoice', '2026-12-01', $1)", [t]);
        const a1 = await first(alpha.id);
        const b1 = await first(beta.id);
        const a2 = await first(alpha.id);
        expect(a1.o_doc_number.endsWith("000001")).toBe(true);
        expect(b1.o_doc_number.endsWith("000001")).toBe(true);
        expect(a2.o_doc_number.endsWith("000002")).toBe(true);
        expect(a1.o_series_code).not.toBe(b1.o_series_code);
        const owners = await all("select code, tenant_id from invoice_series where code = any($1)", [[a1.o_series_code, b1.o_series_code]]);
        expect(Object.fromEntries(owners.map((r) => [r.code, r.tenant_id])))
            .toEqual({ [a1.o_series_code]: alpha.id, [b1.o_series_code]: beta.id });
    });

    it("makes a series for a client created later", async () => {
        const gamma = await createClient("gamma-ev");
        const row = await one("select count(*)::int as n from invoice_series where tenant_id = $1 and document_type = 'bill'", [gamma.id]);
        expect(row.n).toBe(1);
    });
});

describe("GST filing is a calendar per client", () => {
    it("locks a month only for the client that filed it", async () => {
        await db.query(
            `insert into finance_periods (tenant_id, period, gstr1_status, gstr1_arn, gstr1_filed_on, gstr1_snapshot)
             values ($1, '2026-10-01', 'filed', 'ARN1', '2026-11-10', '{}')`, [alpha.id]);
        const forAlpha = await one("select open_return_period('2026-10-15', $1) as p", [alpha.id]);
        const forBeta = await one("select open_return_period('2026-10-15', $1) as p", [beta.id]);
        expect(String(forAlpha.p)).toContain("2026");
        expect(new Date(forAlpha.p).getUTCMonth()).toBe(10); // November: October is filed for alpha
        expect(new Date(forBeta.p).getUTCMonth()).toBe(9);  // October still open for beta
    });

    it("lets two clients keep a record for the same month", async () => {
        await db.query("insert into finance_periods (tenant_id, period) values ($1, '2026-09-01')", [alpha.id]);
        await db.query("insert into finance_periods (tenant_id, period) values ($1, '2026-09-01')", [beta.id]);
        await expect(db.query("insert into finance_periods (tenant_id, period) values ($1, '2026-09-01')", [beta.id]))
            .rejects.toThrow(/duplicate key|unique/);
    });

    it("stamps a month with the first client when none is named, like other settings", async () => {
        const row = await one("insert into finance_periods (period) values ('2026-08-01') returning tenant_id");
        expect(row.tenant_id).toBe(alpha.id);
    });
});

describe("the login token names the client", () => {
    const claimsFor = async (userId) =>
        (await one("select public.custom_access_token_hook($1::jsonb) -> 'claims' as c",
            [JSON.stringify({ user_id: userId, claims: { sub: userId } })])).c;

    it("adds the client of a rider and of an administrator", async () => {
        expect((await claimsFor(betaRider)).tenant_id).toBe(beta.id);
        expect((await claimsFor(alpha.admin)).tenant_id).toBe(alpha.id);
        expect((await claimsFor(betaRider)).user_role).toBe("rider");
    });

    it("adds none for the Super Admin team", async () => {
        expect((await claimsFor(operator)).tenant_id).toBeUndefined();
    });
});
