import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase, FakeSupabase } from "./helpers/fakeSupabase";

/** Marking a deposit as handed back by the company itself (UPI, cash, bank, card). */
const h = vi.hoisted(() => ({
    fake: null as unknown as FakeSupabase,
    deposit: null as unknown as Record<string, unknown>,
    refund: null as unknown as Record<string, unknown> | null,
    audit: vi.fn(async (_entry: unknown) => undefined),
}));

vi.mock("../src/config/supabase", () => ({
    supabaseAdmin: { from: (table: string) => h.fake.from(table), rpc: (...a: unknown[]) => h.fake.rpc(...a) },
}));
vi.mock("../src/modules/notifications/notifications.service", () => ({ notifyUser: vi.fn(async () => undefined) }));
vi.mock("../src/modules/notifications/notify.service", () => ({ notify: vi.fn(async () => undefined) }));
vi.mock("../src/common/audit", () => ({ writeAudit: h.audit }));
vi.mock("../src/modules/deposits/deposits.service", () => ({
    getDepositForSubscription: vi.fn(async () => h.deposit),
    getDepositForSubscriptionOrNull: vi.fn(async () => ({ ...h.deposit, refundable_amount: 1500 })),
    refundableAmountForSubscription: vi.fn(async () => 1500),
}));

import { recordDepositReturn } from "../src/modules/refunds/refunds.service";
import type { AuthContext } from "../src/types";

const ADMIN = { id: "admin-1", role: "admin" } as unknown as AuthContext;
const base = { deposit_id: "dep-1", method: "upi" as const, amount: 1500 };

beforeEach(() => {
    vi.clearAllMocks();
    h.deposit = {
        id: "dep-1", subscription_id: "sub-1", amount: 1500, status: "held", is_refundable: true,
        refund_eligible_on: "2020-01-01", min_rental_days_required: 0, subscriptions: { user_id: "rider-1" },
    };
    h.refund = null;
    h.fake = createFakeSupabase((q) => {
        if (q.table === "payment_transactions") {
            return { data: [{ id: "txn-1", amount: 2000, payment_orders: { user_id: "rider-1" } }] };
        }
        if (q.table === "refunds") {
            if (q.op === "insert") {
                h.refund = { id: "refund-1", ...(q.payload as object) };
                return { data: { ...h.refund } };
            }
            if (q.op === "update") {
                Object.assign(h.refund!, q.payload);
                return { data: [{ id: h.refund!.id }] };
            }
            return { data: q.single ? h.refund && { ...h.refund } : [] };
        }
        if (q.table === "deposits" && q.op === "select") return { data: { ...h.deposit } };
        return { data: q.single ? null : [] };
    });
});

describe("recordDepositReturn", () => {
    it("records the money as paid and releases the deposit", async () => {
        await recordDepositReturn({ ...base, reference: "4123" }, ADMIN);

        expect(h.refund).toMatchObject({
            amount: 1500, gross_amount: 1500, deduction_other_charges: 0, status: "succeeded",
            paid_by: "bank_transfer", review_note: "Refunded by UPI · ref 4123", reason: "deposit_release",
        });
        expect(h.fake.on("deposits", "update")[0]?.payload).toMatchObject({ status: "released" });
    });

    it("books cash as cash", async () => {
        await recordDepositReturn({ ...base, method: "cash" }, ADMIN);
        expect(h.refund?.paid_by).toBe("cash");
    });

    it("completes the refund already waiting instead of adding a second", async () => {
        h.refund = { id: "refund-0", user_id: "rider-1", status: "pending", gross_amount: 1500, amount: 1500 };
        await recordDepositReturn(base, ADMIN);

        expect(h.fake.on("refunds", "insert")).toHaveLength(0);
        expect(h.refund).toMatchObject({ id: "refund-0", status: "succeeded" });
    });

    it.each(["succeeded", "processing"])("refuses when a refund is already %s", async (status) => {
        h.refund = { id: "refund-0", user_id: "rider-1", status, gross_amount: 1500, amount: 1500 };
        await expect(recordDepositReturn(base, ADMIN)).rejects.toMatchObject({ status: 409 });
        expect(h.fake.on("refunds", "update")).toHaveLength(0);
    });

    it("refuses a deposit that is not held", async () => {
        h.deposit.status = "released";
        await expect(recordDepositReturn(base, ADMIN)).rejects.toMatchObject({ status: 422 });
    });

    it("refuses more than is refundable", async () => {
        await expect(recordDepositReturn({ ...base, amount: 1600 }, ADMIN)).rejects.toMatchObject({ status: 422 });
        expect(h.refund).toBeNull();
    });

    it("needs a note to keep part of the money, and records what was kept", async () => {
        await expect(recordDepositReturn({ ...base, amount: 1000 }, ADMIN)).rejects.toMatchObject({ status: 422 });

        await recordDepositReturn({ ...base, amount: 1000, note: "Broken mirror" }, ADMIN);
        expect(h.refund).toMatchObject({ amount: 1000, deduction_other_charges: 500 });
    });

    it("needs a note to return a deposit before it is due, and audits it as early", async () => {
        h.deposit.refund_eligible_on = null;
        await expect(recordDepositReturn(base, ADMIN)).rejects.toMatchObject({ status: 422 });
        expect(h.refund).toBeNull();

        await recordDepositReturn({ ...base, note: "Rider is leaving town" }, ADMIN);
        expect(h.audit).toHaveBeenCalledWith(expect.objectContaining({
            after: expect.objectContaining({ early: true, method: "upi" }),
        }));
    });
});
