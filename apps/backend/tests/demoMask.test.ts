import { describe, it, expect } from "vitest";
import { isDemoMaskedAccount, maskDemoPayload, maskEmailMiddle, maskMiddleTwo } from "../src/common/demoMask";

describe("demo account masking (middle two characters)", () => {
    it("recognises only the configured demo account", () => {
        expect(isDemoMaskedAccount("demo@gmail.com")).toBe(true);
        expect(isDemoMaskedAccount("  Demo@Gmail.com ")).toBe(true);
        expect(isDemoMaskedAccount("admin@gmail.com")).toBe(false);
        expect(isDemoMaskedAccount(undefined)).toBe(false);
    });

    it("masks the middle two letters/digits and keeps the rest", () => {
        expect(maskMiddleTwo("9600999047")).toBe("9600••9047");
        expect(maskMiddleTwo("+919841100001")).toBe("+91984••00001");
        expect(maskMiddleTwo("600100")).toBe("60••00");
        expect(maskMiddleTwo("1996-03-14")).toBe("199•-•3-14");
        expect(maskMiddleTwo("4821")).toBe("4••1");
        expect(maskMiddleTwo("abc")).toBe("abc"); // too short
    });

    it("masks only the local part of an email", () => {
        expect(maskEmailMiddle("arjun.kumar@example.com")).toBe("arjun••umar@example.com".replace("arjun••umar", maskMiddleTwo("arjun.kumar")));
        expect(maskEmailMiddle("arjun.kumar@example.com").endsWith("@example.com")).toBe(true);
    });

    it("masks personal fields at any depth, keeps names and city, nulls photos and document links", () => {
        const out = maskDemoPayload({
            data: [{
                full_name: "Arjun Kumar", phone: "9841100001", email: "arjun@example.com",
                date_of_birth: "1996-03-14", address_line_1: "12 Gandhi St", city: "Chennai", postal_code: "600100",
                emergency_contact_name: "Lakshmi", emergency_contact_phone: "9841100101",
                profile_photo_url: "u1/a.jpg", rider: { phone: "9841100002" },
                doc: { url: "https://x/signed", document_type: "aadhaar" },
            }],
        });
        const row = out.data[0];
        expect(row.full_name).toBe("Arjun Kumar");
        expect(row.city).toBe("Chennai");
        expect(row.phone).toBe("9841••0001");
        expect(row.rider.phone).toBe("9841••0002");
        expect(row.email).not.toBe("arjun@example.com");
        expect(row.email.endsWith("@example.com")).toBe(true);
        expect(row.date_of_birth).toBe("199•-•3-14");
        expect(row.address_line_1).toBe("12 Ga••hi St");
        expect(row.postal_code).toBe("60••00");
        expect(row.emergency_contact_name).toBe("Lak••mi".replace("Lak••mi", maskMiddleTwo("Lakshmi")));
        expect(row.profile_photo_url).toBeNull();
        expect(row.doc.url).toBeNull();
    });

    it("leaves the caller's own phone and email alone, and non-strings", () => {
        const own = { phone: "+919600999047", email: "demo@gmail.com" };
        expect(maskDemoPayload({ phone: "9600999047", email: "demo@gmail.com" }, own)).toEqual({ phone: "9600999047", email: "demo@gmail.com" });
        expect(maskDemoPayload({ phone: null, count: 3 })).toEqual({ phone: null, count: 3 });
    });
});
