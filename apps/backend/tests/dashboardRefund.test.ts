import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabase, FakeSupabase } from "./helpers/fakeSupabase";

/**
 * Prod, 2026-12-04: the first live refund failed with Razorpay
 * `403 Access is forbidden` — the live refund API only accepts allowlisted
 * static IPs (Razorpay ticket #22238087), and Render's are neither. Until a
 * static egress exists, refunds are paid from the Razorpay dashboard and
 * recorded here by their rfnd_ id.
 *
 * Same incident: the ₹1,350 settlement refund of a ₹1,500 deposit (₹150
 * other charges) would have left the deposit "Held" forever even once paid.
 */
const h = vi.hoisted(() => ({
    fake: null as unknown as FakeSupabase,
    row: null as unknown as Record<string, unknown>,
    fetchRefund: vi.fn(),
    paymentsRefund: vi.fn(),
    notifyUser: vi.fn(async () => undefined),
    deposit: { id: "dep-1", status: "held", amount: 1500, refundable_amount: 1500 } as Record<string, unknown>,
}));

vi.mock("../src/config/supabase", () => ({
    supabaseAdmin: { from: (table: string) => h.fake.from(table), rpc: (...a: unknown[]) => h.fake.rpc(...a) },
}));
vi.mock("../src/config/razorpay", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../src/config/razorpay")>()),
    getRazorpay: () => ({ refunds: { fetch: h.fetchRefund }, payments: { refund: h.paymentsRefund } }),
}));
vi.mock("../src/modules/notifications/notifications.service", () => ({ notifyUser: h.notifyUser }));
vi.mock("../src/modules/notifications/notify.service", () => ({ notify: vi.fn(async () => undefined) }));
vi.mock("../src/common/audit", () => ({ writeAudit: vi.fn(async () => undefined) }));
vi.mock("../src/modules/deposits/deposits.service", () => ({
    getDepositForSubscription: vi.fn(async () => h.deposit),
    getDepositForSubscriptionOrNull: vi.fn(async () => h.deposit),
    refundableAmountForSubscription: vi.fn(async () => 1500),
}));

import { env } from "../src/config/env";
import { refundApiEnabled } from "../src/config/razorpay";
import {
    processRefund, recordDashboardRefund, releaseDepositIfFullyRefunded, RIDER_REFUND_FAILURE_NOTE, toMyRefundRow,
} from "../src/modules/refunds/refunds.service";
import type { RefundRow } from "../src/modules/refunds/refunds.types";
import type { AuthContext } from "../src/types";

const ADMIN = { id: "admin-1", role: "admin" } as unknown as AuthContext;
const PAY_ID = "pay_TovLlcCvNAKVgr";
const RFND_ID = "rfnd_U83hHfYlV2in6D";

const original = { keyId: env.razorpayKeyId, flag: env.razorpayRefundApiEnabled, sim: env.refundSimulationMode };

function freshRow(overrides: Record<string, unknown> = {}) {
    return {
        id: "refund-1", user_id: "rider-1", payment_transaction_id: "txn-1",
        amount: 1350, gross_amount: 1350, status: "failed", reason: "settlement",
        reviewed_at: "2026-12-04T14:39:53Z", gateway_refund_id: null, attempt_count: 5,
        failure_reason: "Access is forbidden", created_at: "2026-12-04T14:39:53Z",
        payment_transactions: {
            gateway_payment_id: PAY_ID,
            payment_orders: {
                invoice_id: "inv-1",
                invoices: { subscription_id: "sub-1", subscriptions: { id: "sub-1", bookings: null, users: null } },
            },
            payment_allocations: [],
        },
        ...overrides,
    };
}

beforeEach(() => {
    vi.clearAllMocks();
    env.razorpayKeyId = "rzp_live_abc";
    env.razorpayRefundApiEnabled = "";
    env.refundSimulationMode = "off";
    h.deposit = { id: "dep-1", status: "held", amount: 1500, refundable_amount: 1500 };
    h.row = freshRow();
    h.fake = createFakeSupabase((q) => {
        if (q.table !== "refunds") return { data: null };
        if (q.op === "select" && q.single) {
            const byGatewayId = q.filters.find(([, col]) => col === "gateway_refund_id");
            if (byGatewayId) return { data: h.row.gateway_refund_id === byGatewayId[2] ? { ...h.row } : null };
            return { data: { ...h.row } };
        }
        if (q.op === "update") {
            Object.assign(h.row, q.payload);
            return { data: [{ id: h.row.id }] };
        }
        return { data: null };
    });
    vi.spyOn(console, "warn").mockImplementation(() => { });
});

afterEach(() => {
    env.razorpayKeyId = original.keyId;
    env.razorpayRefundApiEnabled = original.flag;
    env.refundSimulationMode = original.sim;
    vi.restoreAllMocks();
});

describe("refundApiEnabled", () => {
    it("is off by default for a live key and on for a test key", () => {
        env.razorpayKeyId = "rzp_live_abc";
        expect(refundApiEnabled()).toBe(false);
        env.razorpayKeyId = "rzp_test_abc";
        expect(refundApiEnabled()).toBe(true);
    });

    it("follows an explicit setting either way", () => {
        env.razorpayRefundApiEnabled = "true";
        expect(refundApiEnabled()).toBe(true);
        env.razorpayKeyId = "rzp_test_abc";
        env.razorpayRefundApiEnabled = "false";
        expect(refundApiEnabled()).toBe(false);
    });
});

describe("processRefund with the refund API off", () => {
    it("never calls Razorpay and leaves the refund untouched", async () => {
        await expect(processRefund("refund-1", ADMIN)).rejects.toMatchObject({ status: 422 });

        expect(h.paymentsRefund).not.toHaveBeenCalled();
        expect(h.fake.on("refunds", "update")).toHaveLength(0);
        expect(h.row.attempt_count).toBe(5);
    });
});

describe("recordDashboardRefund", () => {
    it("completes a refund Razorpay confirms as processed, releasing a settled deposit", async () => {
        h.fetchRefund.mockResolvedValue({ id: RFND_ID, payment_id: PAY_ID, amount: 135000, status: "processed" });

        await recordDashboardRefund("refund-1", { gateway_refund_id: RFND_ID }, ADMIN);

        expect(h.row).toMatchObject({ status: "succeeded", gateway_refund_id: RFND_ID, failure_reason: null });
        const release = h.fake.on("deposits", "update")[0];
        expect(release?.payload).toMatchObject({ status: "released" });
        expect(h.notifyUser).toHaveBeenCalledWith("rider-1", expect.objectContaining({ template: "refund_completed" }));
    });

    it("leaves a refund Razorpay still has pending at processing for the webhook", async () => {
        h.fetchRefund.mockResolvedValue({ id: RFND_ID, payment_id: PAY_ID, amount: 135000, status: "pending" });

        await recordDashboardRefund("refund-1", { gateway_refund_id: RFND_ID }, ADMIN);

        expect(h.row).toMatchObject({ status: "processing", gateway_refund_id: RFND_ID });
        expect(h.notifyUser).not.toHaveBeenCalled();
    });

    it("rejects a refund id for a different payment", async () => {
        h.fetchRefund.mockResolvedValue({ id: RFND_ID, payment_id: "pay_someoneElse1", amount: 135000, status: "processed" });

        await expect(recordDashboardRefund("refund-1", { gateway_refund_id: RFND_ID }, ADMIN))
            .rejects.toMatchObject({ status: 422 });
        expect(h.fake.on("refunds", "update")).toHaveLength(0);
    });

    it("rejects a refund id for a different amount", async () => {
        h.fetchRefund.mockResolvedValue({ id: RFND_ID, payment_id: PAY_ID, amount: 410000, status: "processed" });

        await expect(recordDashboardRefund("refund-1", { gateway_refund_id: RFND_ID }, ADMIN))
            .rejects.toMatchObject({ status: 422 });
        expect(h.fake.on("refunds", "update")).toHaveLength(0);
    });

    it("rejects an id Razorpay does not recognise", async () => {
        h.fetchRefund.mockRejectedValue({ statusCode: 400, error: { description: "The id provided does not exist" } });

        await expect(recordDashboardRefund("refund-1", { gateway_refund_id: RFND_ID }, ADMIN))
            .rejects.toMatchObject({ status: 422 });
        expect(h.fake.on("refunds", "update")).toHaveLength(0);
    });

    it("rejects a malformed id without asking Razorpay", async () => {
        await expect(recordDashboardRefund("refund-1", { gateway_refund_id: "pay_TovLlcCvNAKVgr" }, ADMIN))
            .rejects.toMatchObject({ status: 422 });
        expect(h.fetchRefund).not.toHaveBeenCalled();
    });

    it("when Razorpay refuses the lookup, records on the admin's word", async () => {
        h.fetchRefund.mockRejectedValue({ statusCode: 403, error: { description: "Access is forbidden" } });

        await recordDashboardRefund("refund-1", { gateway_refund_id: RFND_ID }, ADMIN);
        expect(h.row).toMatchObject({ status: "processing", gateway_refund_id: RFND_ID });
        expect(h.notifyUser).not.toHaveBeenCalled();

        h.row = freshRow();
        await recordDashboardRefund("refund-1", { gateway_refund_id: RFND_ID, confirmed_processed: true }, ADMIN);
        expect(h.row).toMatchObject({ status: "succeeded", gateway_refund_id: RFND_ID });
    });

    it("refuses an unreviewed pending refund and an already-succeeded one", async () => {
        h.row = freshRow({ status: "pending", reviewed_at: null });
        await expect(recordDashboardRefund("refund-1", { gateway_refund_id: RFND_ID }, ADMIN))
            .rejects.toMatchObject({ status: 422 });

        h.row = freshRow({ status: "succeeded" });
        await expect(recordDashboardRefund("refund-1", { gateway_refund_id: RFND_ID }, ADMIN))
            .rejects.toMatchObject({ status: 409 });
    });
});

describe("releaseDepositIfFullyRefunded", () => {
    it("releases on a settlement or deposit refund below the refundable amount", async () => {
        await releaseDepositIfFullyRefunded("sub-1", 1350, "settlement");
        expect(h.fake.on("deposits", "update")).toHaveLength(1);

        await releaseDepositIfFullyRefunded("sub-1", 1400, "deposit_release");
        expect(h.fake.on("deposits", "update")).toHaveLength(2);
    });

    it("still needs the full refundable amount for any other refund", async () => {
        await releaseDepositIfFullyRefunded("sub-1", 1350, "booking_cancellation");
        await releaseDepositIfFullyRefunded("sub-1", 1350);
        expect(h.fake.on("deposits", "update")).toHaveLength(0);

        await releaseDepositIfFullyRefunded("sub-1", 1500, "booking_cancellation");
        expect(h.fake.on("deposits", "update")).toHaveLength(1);
    });
});

describe("toMyRefundRow", () => {
    it("never shows a rider the gateway's raw failure text", () => {
        const failed = toMyRefundRow({
            status: "failed", failure_reason: "Access is forbidden [BAD_REQUEST_ERROR] (HTTP 403)",
        } as unknown as RefundRow);
        expect(failed.failure_reason).toBe(RIDER_REFUND_FAILURE_NOTE);

        const fine = toMyRefundRow({ status: "processing", failure_reason: null } as unknown as RefundRow);
        expect(fine.failure_reason).toBeNull();
    });
});
