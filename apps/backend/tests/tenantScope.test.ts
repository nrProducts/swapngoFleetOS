import { describe, expect, it } from "vitest";
import { runWithTenant } from "../src/common/tenantContext";
import { NoTenantError, scoped } from "../src/config/tenantScope";

/** A stand-in for the service-role client that records what it was asked. */
function fakeClient() {
    const calls: { table: string; op: string; args: unknown[]; filters: [string, unknown][] }[] = [];
    const raw = {
        rpc: (fn: string) => ({ fn }),
        from(table: string) {
            const start = (op: string) => (...args: unknown[]) => {
                const call = { table, op, args, filters: [] as [string, unknown][] };
                calls.push(call);
                const chain: any = { eq: (col: string, val: unknown) => { call.filters.push([col, val]); return chain; } };
                return chain;
            };
            return { select: start("select"), insert: start("insert"), upsert: start("upsert"), update: start("update"), delete: start("delete") };
        },
    };
    return { db: scoped(raw as any) as any, calls };
}

describe("the scoped service-role client", () => {
    it("limits reads, updates and deletes of a client's table to the client", () => {
        const { db, calls } = fakeClient();
        runWithTenant("client-a", () => {
            db.from("rentals").select("*");
            db.from("rentals").update({ status: "x" });
            db.from("invoices").delete();
        });
        expect(calls.map((c) => c.filters)).toEqual([
            [["tenant_id", "client-a"]], [["tenant_id", "client-a"]], [["tenant_id", "client-a"]],
        ]);
    });

    it("names the client on new rows, one or many, without overriding one already named", () => {
        const { db, calls } = fakeClient();
        runWithTenant("client-a", () => {
            db.from("bookings").insert({ a: 1 });
            db.from("bookings").insert([{ a: 1 }, { a: 2, tenant_id: "client-b" }]);
            db.from("finance_periods").upsert({ period: "2026-10-01" }, { onConflict: "tenant_id,period" });
        });
        expect(calls[0].args[0]).toEqual({ a: 1, tenant_id: "client-a" });
        expect(calls[1].args[0]).toEqual([{ a: 1, tenant_id: "client-a" }, { a: 2, tenant_id: "client-b" }]);
        expect(calls[2].args[0]).toEqual({ period: "2026-10-01", tenant_id: "client-a" });
    });

    it("follows the running request's client, not the one before it", () => {
        const { db, calls } = fakeClient();
        runWithTenant("client-a", () => db.from("rentals").select("*"));
        runWithTenant("client-b", () => db.from("rentals").select("*"));
        expect(calls.map((c) => c.filters[0][1])).toEqual(["client-a", "client-b"]);
    });

    it("fails closed with no client set", () => {
        const { db, calls } = fakeClient();
        expect(() => db.from("rentals").select("*")).toThrow(NoTenantError);
        expect(() => db.from("invoice_series").insert({ code: "x" })).toThrow(NoTenantError);
        expect(calls).toHaveLength(0);
    });

    it("leaves shared tables and non-table calls alone", () => {
        const { db, calls } = fakeClient();
        // A shared table reads the same for everyone, with or without a client.
        db.from("features").select("*");
        expect(calls[0].filters).toEqual([]);
        expect(db.rpc("client_of_staff")).toEqual({ fn: "client_of_staff" });
    });
});
