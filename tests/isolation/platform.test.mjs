// Isolation of the platform layer (20261210100000_platform_super_admin.sql).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildDatabase } from "./support/database.mjs";

const TENANT_TABLES = [
    "tenants", "tenant_features", "saas_subscriptions", "saas_invoices", "tenant_memberships",
];
const PLATFORM_TABLES = [
    ...TENANT_TABLES, "saas_plans", "features", "plan_features", "platform_users", "platform_audit_log",
];

let db;
let operator; // an active platform user
let outsider; // a signed-in person with no platform access
let alpha;
let beta;

const one = async (sql, params) => (await db.query(sql, params)).rows[0];

async function login(email) {
    const row = await one(
        "insert into auth.users (email, raw_user_meta_data) values ($1, $2) returning id",
        [email, { full_name: email }],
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

async function createClient(slug, extra = {}) {
    const admin = await login(`admin@${slug}.test`);
    const client = { name: slug, slug, contact_email: `ops@${slug}.test`, plan_key: "basic", ...extra };
    const row = await one("select platform_create_client($1, $2, $3, $4) as id", [
        operator, client, admin, `admin@${slug}.test`,
    ]);
    return row.id;
}

const featureOn = async (tenant, key) => {
    const { features } = (await one("select platform_get_client($1) as c", [tenant])).c;
    return features.find((f) => f.key === key).enabled;
};

beforeAll(async () => {
    db = await buildDatabase();
    operator = await login("operator@swapngo.test");
    outsider = await login("outsider@elsewhere.test");
    await db.query("select platform_grant_access('operator@swapngo.test', 'Operator')");
    alpha = await createClient("alpha-ev");
    beta = await createClient("beta-ev");
    await db.query("select platform_update_client($1, $2, $3)", [operator, beta, { custom_price_per_vehicle: 99 }]);
    await db.query("select platform_create_invoice($1, $2, '2026-01-01', '2026-01-31', 5)", [operator, beta]);
});

afterAll(async () => {
    await db?.close();
});

describe("no browser role can reach the platform layer", () => {
    for (const role of ["anon", "authenticated"]) {
        it(`${role} cannot read any platform table, even naming a client in its token`, async () => {
            for (const table of PLATFORM_TABLES) {
                await expect(
                    as(role, { sub: outsider, tenant_id: alpha }, () => db.query(`select * from ${table}`)),
                    table,
                ).rejects.toThrow(/permission denied/);
            }
        });

        it(`${role} cannot execute any platform function`, async () => {
            const { rows } = await db.query(
                `select p.proname from pg_proc p
                  where p.pronamespace = 'public'::regnamespace and p.proname like 'platform\\_%'
                    and has_function_privilege($1, p.oid, 'execute')`,
                [role],
            );
            expect(rows).toEqual([]);
        });
    }

    it("the API role cannot grant Super Admin access", async () => {
        await expect(
            as("service_role", {}, () =>
                db.query("select platform_grant_access('outsider@elsewhere.test', 'x')"),
            ),
        ).rejects.toThrow(/permission denied/);
    });

    it("a login created with platform-looking metadata gets no platform access", async () => {
        const row = await one(
            "insert into auth.users (email, raw_user_meta_data) values ('sneaky@x.test', $1) returning id",
            [{ full_name: "s", platform_user: true, role: "admin" }],
        );
        await expect(
            db.query("select platform_set_client_status($1, $2, true, 'x')", [row.id, alpha]),
        ).rejects.toThrow(/Not a platform user/);
        expect((await one("select status from tenants where id = $1", [alpha])).status).toBe("trial");
    });
});

describe("one client's policy never returns another's rows", () => {
    // Nothing grants these tables to a browser role today. Grant them inside a
    // rolled-back transaction to prove the policies hold if something ever does.
    async function visible(claims) {
        await db.exec("begin");
        try {
            await db.exec(`grant select on ${TENANT_TABLES.join(", ")} to authenticated`);
            return await as("authenticated", claims, async () => {
                const seen = {};
                for (const table of TENANT_TABLES) {
                    const column = table === "tenants" ? "id" : "tenant_id";
                    seen[table] = (await db.query(`select distinct ${column} as t from ${table}`)).rows.map((r) => r.t);
                }
                return seen;
            });
        } finally {
            await db.exec("rollback");
        }
    }

    it("shows a client only itself", async () => {
        const seen = await visible({ sub: outsider, tenant_id: alpha });
        for (const [table, ids] of Object.entries(seen)) {
            expect(ids.filter((id) => id !== alpha), table).toEqual([]);
        }
        expect(seen.tenants).toEqual([alpha]);
    });

    it("shows nothing without a client in the token", async () => {
        const seen = await visible({ sub: outsider });
        expect(Object.values(seen).flat()).toEqual([]);
    });

    it("ignores a client id the user put in their own metadata", async () => {
        const seen = await visible({ sub: outsider, user_metadata: { tenant_id: alpha } });
        expect(Object.values(seen).flat()).toEqual([]);
    });

    it("every tenant table has row-level security and a current_tenant() policy", async () => {
        for (const table of TENANT_TABLES) {
            const row = await one(
                `select c.relrowsecurity as rls,
                        exists (select 1 from pg_policies p where p.schemaname = 'public'
                                 and p.tablename = c.relname and p.qual like '%current_tenant()%') as policy
                   from pg_class c where c.oid = ('public.' || $1)::regclass`,
                [table],
            );
            expect(row, table).toEqual({ rls: true, policy: true });
        }
    });
});

describe("platform actions", () => {
    it("refuses an actor who is not a platform user", async () => {
        await expect(
            db.query("select platform_save_plan($1, 'basic', $2)", [outsider, { price_per_vehicle: 1 }]),
        ).rejects.toThrow(/Not a platform user/);
        expect((await one("select price_per_vehicle from saas_plans where key = 'basic'")).price_per_vehicle).toBeNull();
    });

    it("creates nothing when any part of a new client fails", async () => {
        const before = (await one("select count(*)::int as n from tenants")).n;
        await expect(createClient("gamma-ev", { features: { vehicles: false } })).rejects.toThrow(/core feature/);
        expect((await one("select count(*)::int as n from tenants")).n).toBe(before);
    });

    it("plan changes reach clients, and a client's own choice survives them", async () => {
        await db.query("select platform_update_client($1, $2, $3)", [operator, beta, { features: { gst: true } }]);
        await db.query("select platform_save_plan($1, 'basic', $2)", [
            operator, { price_per_vehicle: 150, max_vehicles: 40, features: ["maintenance"] },
        ]);
        expect(await featureOn(alpha, "maintenance")).toBe(true);
        expect(await featureOn(alpha, "gst")).toBe(false);
        expect(await featureOn(beta, "gst")).toBe(true);
        expect(await featureOn(alpha, "bookings")).toBe(true);
    });

    it("switching a feature off platform-wide beats a client's own choice", async () => {
        await db.query("select platform_save_feature($1, 'gst', $2)", [operator, { is_available: false }]);
        expect(await featureOn(beta, "gst")).toBe(false);
        await db.query("select platform_save_feature($1, 'gst', $2)", [operator, { is_available: true }]);
    });

    it("bills the client's own price, once per period", async () => {
        const invoice = await one("select amount, status from saas_invoices where tenant_id = $1", [beta]);
        expect(Number(invoice.amount)).toBe(495);
        await expect(
            db.query("select platform_create_invoice($1, $2, '2026-01-01', '2026-01-31', 5)", [operator, beta]),
        ).rejects.toThrow(/uq_saas_invoices_period/);
    });

    it("requires a reason to suspend, and reactivates", async () => {
        await expect(
            db.query("select platform_set_client_status($1, $2, true, ' ')", [operator, alpha]),
        ).rejects.toThrow(/reason/);
        await db.query("select platform_set_client_status($1, $2, true, 'Unpaid')", [operator, alpha]);
        await db.query("select platform_set_client_status($1, $2, false, null)", [operator, alpha]);
        expect((await one("select status from tenants where id = $1", [alpha])).status).toBe("active");
    });

    it("keeps one client's images out of another's folder", async () => {
        await expect(
            db.query("select platform_set_client_branding($1, $2, 'logo', $3)", [
                operator, alpha, `clients/${beta}/logo.png`,
            ]),
        ).rejects.toThrow(/outside/);
    });

    it("activates only the invitee's own membership", async () => {
        const { user_id } = await one("select user_id from tenant_memberships where tenant_id = $1", [alpha]);
        await db.query("select platform_accept_invitations($1)", [user_id]);
        expect((await one("select status from tenant_memberships where tenant_id = $1", [alpha])).status).toBe("active");
        expect((await one("select status from tenant_memberships where tenant_id = $1", [beta])).status).toBe("invited");
    });

    it("adds an administrator to one client only, and only for a platform user", async () => {
        const person = await login("second@beta-ev.test");
        const add = (actor, tenant) =>
            one("select platform_add_client_admin($1, $2, $3, 'second@beta-ev.test') as status", [actor, tenant, person]);

        await expect(add(outsider, beta)).rejects.toThrow(/Not a platform user/);
        expect((await add(operator, beta)).status).toBe("invited");
        await expect(add(operator, beta)).rejects.toThrow(/already an administrator/);
        const rows = (await db.query("select tenant_id, role from tenant_memberships where user_id = $1", [person])).rows;
        expect(rows).toEqual([{ tenant_id: beta, role: "client_admin" }]);
    });

    it("cannot rewrite the audit log", async () => {
        await expect(db.query("delete from platform_audit_log")).rejects.toThrow(/append-only/);
        await expect(db.query("update platform_audit_log set action = 'x'")).rejects.toThrow(/append-only/);
    });

    it("returns the dashboard, lists and invoices", async () => {
        const dashboard = (await one("select platform_dashboard() as d")).d;
        expect(dashboard.total_clients).toBe(2);
        expect(dashboard.monthly).toHaveLength(12);
        const clients = (await one("select platform_list_clients('beta', '', '', 20, 0) as r")).r;
        expect(clients.total).toBe(1);
        expect((await one("select platform_list_plans() as r")).r).toHaveLength(3);
        expect((await one("select platform_list_features() as r")).r.length).toBeGreaterThan(10);
        expect((await one("select platform_list_invoices('', 20, 0) as r")).r.total).toBe(1);
        expect((await one("select platform_list_audit($1, 50, 0) as r", [beta])).r.total).toBeGreaterThan(0);
    });
});
