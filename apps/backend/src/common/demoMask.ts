import { env } from "../config/env";

/**
 * Privacy masking for the shared DEMO staff account.
 *
 * The demo login is handed to people who are only meant to look around, so
 * rider personal data is partly hidden: the middle two letters or digits of a
 * value are replaced (9600999047 → 9600••9047, arjun@x.com → ar••n@x.com).
 * Names, city and state are shown as is, so the console still reads sensibly;
 * contact details, address lines, dates of birth, ID-document data and photos
 * are masked. Masking happens at the edge, on the JSON the API is about to
 * send, so every endpoint is covered without each one having to remember.
 *
 * Which accounts: `DEMO_MASKED_EMAILS` (comma separated, default
 * "demo@gmail.com"), matched against the signed-in account's email. Every other
 * account is untouched.
 */

const maskedEmails = (): Set<string> =>
    new Set(env.demoMaskedEmails.map((e) => e.trim().toLowerCase()).filter(Boolean));

export function isDemoMaskedAccount(email: string | null | undefined): boolean {
    return !!email && maskedEmails().has(email.trim().toLowerCase());
}

const isAlnum = (c: string): boolean => /[0-9A-Za-z]/.test(c);

/**
 * Replaces the middle two letters/digits with bullets, leaving the rest (and any
 * +, spaces, commas, dashes) as written. Values with fewer than four letters or
 * digits are returned unchanged.
 */
export function maskMiddleTwo(value: string): string {
    const at: number[] = [];
    for (let i = 0; i < value.length; i++) if (isAlnum(value[i])) at.push(i);
    if (at.length < 4) return value;
    const first = Math.floor((at.length - 2) / 2);
    const chars = value.split("");
    chars[at[first]] = "•";
    chars[at[first + 1]] = "•";
    return chars.join("");
}

/** An email: only the part before the @ is masked, so the domain still reads. */
export function maskEmailMiddle(value: string): string {
    const at = value.indexOf("@");
    return at > 0 ? maskMiddleTwo(value.slice(0, at)) + value.slice(at) : maskMiddleTwo(value);
}

/** key → how to mask a string value of that key. null = drop the value (photos and document links). */
const MASKERS: Record<string, (v: string) => string | null> = {
    phone: maskMiddleTwo,
    emergency_contact_phone: maskMiddleTwo,
    nominee_phone: maskMiddleTwo,
    email: maskEmailMiddle,
    nominee_email: maskEmailMiddle,
    date_of_birth: maskMiddleTwo,
    address_line_1: maskMiddleTwo,
    address_line_2: maskMiddleTwo,
    line_1: maskMiddleTwo,
    line_2: maskMiddleTwo,
    postal_code: maskMiddleTwo,
    emergency_contact_name: maskMiddleTwo,
    nominee_full_name: maskMiddleTwo,
    document_number_last4: maskMiddleTwo,
    profile_photo_url: () => null,
    photo_storage_path: () => null,
    front_storage_path: () => null,
    back_storage_path: () => null,
};

/**
 * Returns a copy of `body` with rider personal data masked, at any depth. The
 * caller's own phone and email are left alone, so the demo user still sees
 * their own details.
 */
export function maskDemoPayload<T>(body: T, own?: { phone?: string | null; email?: string | null }): T {
    const ownPhone = own?.phone?.replace(/\D/g, "").slice(-10);
    const ownEmail = own?.email?.trim().toLowerCase();
    const isOwn = (key: string, v: string): boolean =>
        (key.endsWith("phone") && !!ownPhone && v.replace(/\D/g, "").slice(-10) === ownPhone) ||
        (key.endsWith("email") && !!ownEmail && v.trim().toLowerCase() === ownEmail);

    const walk = (node: unknown): unknown => {
        if (Array.isArray(node)) return node.map(walk);
        if (node && typeof node === "object" && !(node instanceof Date) && !Buffer.isBuffer(node)) {
            const src = node as Record<string, unknown>;
            // A KYC document preview link: {url, document_type, …} — never hand it over.
            const isDocumentLink = typeof src.url === "string" && "document_type" in src;
            const out: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(src)) {
                const mask = MASKERS[k];
                if (mask && typeof v === "string" && v !== "") {
                    out[k] = isOwn(k, v) ? v : mask(v);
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
