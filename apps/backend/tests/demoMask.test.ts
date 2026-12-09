import { describe, it, expect } from "vitest";
import { isDemoMaskedAccount, maskDemoPayload } from "../src/common/demoMask";

describe("demo account privacy masking", () => {
    it("recognises only the configured demo account", () => {
        expect(isDemoMaskedAccount("demo@gmail.com")).toBe(true);
        expect(isDemoMaskedAccount("  Demo@Gmail.com ")).toBe(true);
        expect(isDemoMaskedAccount("admin@gmail.com")).toBe(false);
        expect(isDemoMaskedAccount(undefined)).toBe(false);
    });

    it("masks rider contact, address, DOB and document data, at any depth", () => {
        const out = maskDemoPayload({
            data: [{
                id: "u1", full_name: "Arjun Kumar", phone: "+919841100001", email: "arjun@example.com",
                date_of_birth: "1996-03-14", address_line_1: "12 Gandhi St", city: "Chennai", postal_code: "600100",
                emergency_contact_name: "Lakshmi", emergency_contact_phone: "+919841100101",
                rider: { phone: "9841100001" }, document_number_last4: "4821",
            }],
        }, "demo@gmail.com");
        const row = out.data[0];
        expect(row.full_name).toBe("Arjun Kumar");
        expect(row.city).toBe("Chennai");
        expect(row.phone).toBe("••••••01");
        expect(row.email).toBe("a•••@••••••");
        expect(row.date_of_birth).toBe("••••-••-••");
        expect(row.address_line_1).toBe("••••••");
        expect(row.postal_code).toBe("••••••");
        expect(row.emergency_contact_name).toBe("••••••");
        expect(row.rider.phone).toBe("••••••01");
        expect(row.document_number_last4).toBe("••••••");
    });

    it("keeps the demo user's own email, and nulls a KYC document link", () => {
        const out = maskDemoPayload({ email: "demo@gmail.com", doc: { url: "https://x/signed", document_type: "aadhaar" } }, "demo@gmail.com");
        expect(out.email).toBe("demo@gmail.com");
        expect(out.doc.url).toBeNull();
    });

    it("leaves null and non-string values alone", () => {
        const out = maskDemoPayload({ phone: null, count: 3, ok: true }, "demo@gmail.com");
        expect(out).toEqual({ phone: null, count: 3, ok: true });
    });
});
