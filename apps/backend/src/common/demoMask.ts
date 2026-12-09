import { env } from "../config/env";

/**
 * Privacy masking for the shared DEMO staff account.
 *
 * The demo login is handed to people who are only meant to look around, so
 * rider contact details, addresses, dates of birth and identity-document data
 * must not reach it. Masking happens at the very edge — on the JSON the API is
 * about to send — so every endpoint (users, bookings, support, returns, KYC,
 * payments, …) is covered without each one having to remember.
 *
 * Which accounts: `DEMO_MASKED_EMAILS` (comma separated, default
 * "demo@gmail.com"), matched against the signed-in account's email. Every
 * other account is untouched. Rider names are kept so the console still reads
 * sensibly; everything that identifies or contacts a person is masked.
 */

const maskedEmails = (): Set<string> =>
    new Set(env.demoMaskedEmails.map((e) => e.trim().toLowerCase()).filter(Boolean));

export function isDemoMaskedAccount(email: string | null | undefined): boolean {
    return !!email && maskedEmails().has(email.trim().toLowerCase());
}

const BULLETS = "••••••";

const maskPhone = (v: string): string => {
    const digits = v.replace(/\D/g, "");
    return digits.length >= 2 ? `${BULLETS}${digits.slice(-2)}` : BULLETS;
};
const maskEmail = (v: string): string => {
    const at = v.indexOf("@");
    return at > 0 ? `${v[0]}•••@${BULLETS}` : BULLETS;
};

type Masker = (value: string) => string | null;

/** key → how to mask a string value of that key. null = drop the value. */
const MASKERS: Record<string, Masker> = {
    phone: maskPhone,
    emergency_contact_phone: maskPhone,
    nominee_phone: maskPhone,
    email: maskEmail,
    nominee_email: maskEmail,
    date_of_birth: () => "••••-••-••",
    address_line_1: () => BULLETS,
    address_line_2: () => BULLETS,
    line_1: () => BULLETS,
    line_2: () => BULLETS,
    postal_code: () => BULLETS,
    emergency_contact_name: () => BULLETS,
    nominee_full_name: () => BULLETS,
    document_number_last4: () => BULLETS,
    profile_photo_url: () => null,
    photo_storage_path: () => null,
    front_storage_path: () => null,
    back_storage_path: () => null,
};

/**
 * Returns a copy of `body` with rider privacy fields masked. Values equal to
 * the caller's own email are left alone, so the demo user still sees its own
 * login in the header and profile.
 */
export function maskDemoPayload<T>(body: T, ownEmail?: string | null): T {
    const own = ownEmail?.trim().toLowerCase();
    const walk = (node: unknown): unknown => {
        if (Array.isArray(node)) return node.map(walk);
        if (node && typeof node === "object" && !(node instanceof Date) && !Buffer.isBuffer(node)) {
            const src = node as Record<string, unknown>;
            // A KYC document preview link: {url, document_type, …} — never hand it over.
            const isDocumentLink = typeof src.url === "string" && "document_type" in src;
            const out: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(src)) {
                const mask = MASKERS[k];
                if (mask && typeof v === "string" && v !== "" && !(own && v.trim().toLowerCase() === own)) {
                    out[k] = mask(v);
                } else if (k === "url" && isDocumentLink) {
                    out[k] = null;
                } else {
                    out[k] = walk(v);
                }
            }
            return out;
        }
        return node;
    };
    return walk(body) as T;
}
