// Payment methods, claims, stock, job cards and reports belong to one client
// (20261213100000_client_payments_stock_jobs_banners.sql).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildDatabase } from "./support/database.mjs";

const TABLES = [
    "client_payment_settings", "payment_claims", "client_home_banners", "job_cards", "parts", "part_movements",
];

let db;
let operator;
let first;
let second;
let rider;

const one = async (sql, params) => (await db.query(sql, params)).rows[0];

async function signUp(email, phone = null) {
    const row = await one(
        "insert into auth.users (email, phone, raw_user_meta_data) values ($1, $2, '{}') returning id",
        [email, phone],
    );
    return row.id;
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

const addPart = async (tenant, name) =>
    (await one("insert into parts (tenant_id, name) values ($1, $2) returning id", [tenant, name])).id;
const move = (tenant, part, quantity) =>
    db.query("select record_part_movement($1, $2, $3, null, null, null, null)", [tenant, part, quantity]);

beforeAll(async () => {
    db = await buildDatabase();
    operator = await signUp("operator@swapngo.test");
    await db.query("select platform_grant_access('operator@swapngo.test', 'Operator')");
    first = await createClient("alpha-ev");
    second = await createClient("beta-ev");
    rider = await signUp(null, "919999900001");
    await db.query("select add_client_rider($1, $2, 'r@x.test')", [first.admin, rider]);
});

afterAll(async () => {
    await db?.close();
});

describe("access rules", () => {
    it("protects every new table by client", async () => {
        for (const table of TABLES) {
            const info = await one(
                `select c.relrowsecurity as rls,
                        has_table_privilege('authenticated', c.oid, 'select') as readable,
                        (select qual from pg_policies p where p.tablename = $1) as policy,
                        exists (select 1 from pg_index i
                                  join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
                                 where i.indrelid = c.oid and a.attname = 'tenant_id') as indexed
                   from pg_class c where c.oid = ('public.' || $1)::regclass`,
                [table],
            );
            expect(info, table).toMatchObject({ rls: true, readable: false, indexed: true });
            expect(info.policy, table).toContain("current_tenant()");
        }
    });
});

describe("spare parts", () => {
    it("lists only the client's own parts with their stock", async () => {
        const mine = await addPart(first.id, "Mirror");
        await addPart(second.id, "Tyre");
        await move(first.id, mine, 5);
        await move(first.id, mine, -2);
        const rows = (await db.query("select name, stock from client_parts($1)", [first.id])).rows;
        expect(rows.map((r) => [r.name, Number(r.stock)])).toEqual([["Mirror", 3]]);
    });

    it("never goes below zero and never touches another client's part", async () => {
        const mine = await addPart(first.id, "Seat");
        await expect(move(first.id, mine, -1)).rejects.toThrow(/Not enough stock/);
        await expect(move(second.id, mine, 1)).rejects.toThrow(/Part not found/);
    });
});

describe("payment claims", () => {
    const claim = (user, method) =>
        db.query("select submit_payment_claim($1, gen_random_uuid(), $2, 100, null, 48)", [user, method]);

    it("refuses a method the client has not turned on", async () => {
        await expect(claim(rider, "upi")).rejects.toThrow(/not available/);
    });

    it("refuses a bill that is not the rider's own", async () => {
        await db.query("insert into client_payment_settings (tenant_id, cash_enabled) values ($1, true)", [first.id]);
        await expect(claim(rider, "cash")).rejects.toThrow(/Bill not found/);
    });

    it("will not switch UPI on without a UPI ID", async () => {
        await expect(
            db.query("insert into client_payment_settings (tenant_id, upi_enabled) values ($1, true)", [second.id]),
        ).rejects.toThrow(/upi_needs_an_id/);
    });
});

describe("reports", () => {
    it("counts only the client's own riders", async () => {
        const today = "2000-01-01";
        const read = async (tenant) =>
            (await one("select report_summary($1, $2, '2100-01-01') as r", [tenant, today])).r;
        expect((await read(first.id)).funnel.signups).toBe(1);
        expect((await read(second.id)).funnel.signups).toBe(0);
        expect((await db.query("select * from report_riders($1, $2, '2100-01-01')", [second.id, today])).rows)
            .toEqual([]);
        for (const name of ["report_bookings", "report_payments"]) {
            await db.query(`select * from ${name}($1, $2, '2100-01-01')`, [first.id, today]);
        }
    });
});
