import { randomInt } from "node:crypto";

const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghjkmnpqrstuvwxyz";
const DIGITS = "23456789";
const ALL = UPPER + LOWER + DIGITS;
const LENGTH = 12;

/**
 * One-time password for an account someone else creates: a staff account made
 * by a client's administrator, or a client administrator made from Super
 * Admin. Excludes visually-ambiguous characters (0/O, 1/l/I) since it is read
 * off a screen and retyped by hand at the first sign-in. Guarantees at least
 * one upper/lower/digit rather than leaving the mix to chance, then shuffles
 * with the same CSPRNG used to pick each character.
 *
 * It is shown once and never stored: the person replaces it at first sign-in.
 */
export function generateTempPassword(): string {
    const pick = (chars: string) => chars[randomInt(chars.length)];
    const chars = [pick(UPPER), pick(LOWER), pick(DIGITS)];
    for (let i = chars.length; i < LENGTH; i++) {
        chars.push(pick(ALL));
    }
    for (let i = chars.length - 1; i > 0; i--) {
        const j = randomInt(i + 1);
        [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    return chars.join("");
}
