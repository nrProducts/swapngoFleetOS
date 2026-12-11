// Riders, hubs and models belong to one client
// (20261212120000_client_riders_hubs_models.sql).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildDatabase } from "./support/database.mjs";

let db;
let operator;
let first; // { id, admin }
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

async function as(role, work) {
    await db.exec(`set role ${role}`);
    try {
        return await work();
    } finally {
        await db.exec("reset role");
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

const addRider = (actor, user) =>
    as("service_role", () => db.query("select add_client_rider($1, $2, 'r@x.test')", [actor, user]));
const maySignIn = async (user) => (await one("select rider_may_sign_in($1) as ok", [user])).ok;
const addHub = (tenant, code, lat) =>
    db.query(
        `insert into hubs (tenant_id, name, code, location)
         values ($1, $2, $2, extensions.st_point(80.2, $3)::extensions.geography)`,
        [tenant, code, lat],
    );
const hubsFor = async (user) => (await db.query("select code from rider_hubs($1)", [user])).rows.map((r) => r.code);

beforeAll(async () => {
    db = await buildDatabase();
    operator = await signUp("operator@swapngo.test");
    await db.query("select platform_grant_access('operator@swapngo.test', 'Operator')");
    first = await createClient("alpha-ev");
    second = await createClient("beta-ev");
    rider = await signUp(null, "919999900001");
});

afterAll(async () => {
    await db?.close();
});

describe("rider sign-in", () => {
    it("is refused until a client has added the rider", async () => {
        expect(await maySignIn(rider)).toBe(false);
        await addRider(first.admin, rider);
        expect(await maySignIn(rider)).toBe(true);
    });

    it("keeps one number with one client", async () => {
        await expect(addRider(second.admin, rider)).rejects.toThrow(/another rental company/);
    });

    it("takes the client from the person adding, not from an argument", async () => {
        const other = await signUp(null, "919999900002");
        await addRider(second.admin, other);
        const row = await one("select client_of_rider($1) as id", [other]);
        expect(row.id).toBe(second.id);
    });
});

describe("hubs", () => {
    it("shows a rider only their own client's hubs, nearest first", async () => {
        await addHub(first.id, "MAIN", 13.0);
        await addHub(second.id, "MAIN", 13.001);
        await addHub(second.id, "NORTH", 13.2);
        expect(await hubsFor(rider)).toEqual(["MAIN"]);
        const nearest = await one("select code, latitude from rider_nearest_hub($1, 13.2, 80.2)", [rider]);
        expect(nearest).toMatchObject({ code: "MAIN", latitude: 13.0 });
    });

    it("lets two clients use the same hub code, but not one client twice", async () => {
        await expect(addHub(first.id, "MAIN", 12.9)).rejects.toThrow(/uq_hubs_client_code/);
    });

    it("gives a new model to the first client when none is named", async () => {
        const row = await one("insert into vehicle_models (name) values ('Test model') returning tenant_id");
        expect(row.tenant_id).toBe(first.id);
    });
});

describe("browser roles", () => {
    for (const role of ["anon", "authenticated"]) {
        it(`${role} cannot call the client functions`, async () => {
            for (const call of [
                `select rider_may_sign_in('${rider}')`,
                `select add_client_rider('${first.admin}', '${rider}', 'x')`,
                `select * from rider_hubs('${rider}')`,
            ]) {
                await expect(as(role, () => db.query(call)), call).rejects.toThrow(/permission denied/);
            }
        });
    }
});
