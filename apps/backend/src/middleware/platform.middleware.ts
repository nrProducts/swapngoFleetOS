/**
 * Who may call the Super Admin API.
 *
 * Deliberately separate from requireAuth: platform access comes only from a row
 * in platform_users, never from public.users.role, token metadata or anything
 * else a person can set about themselves.
 */
import { NextFunction, Request, Response } from "express";
import { supabaseUnscoped as supabaseAdmin } from "../config/supabase";
import { env } from "../config/env";
import { AppError, forbidden, serviceUnavailable, unauthenticated } from "../common/AppError";
import { isAuthInfraError } from "./auth.middleware";
import { PlatformUser, whoami } from "../modules/platform/platform.service";

export interface PlatformRequest extends Request {
    platformUser?: PlatformUser;
    /** The verified login, set for any valid token. */
    loginId?: string;
}

/** A valid login token. Says nothing about what the person may do. */
export async function requireLogin(req: PlatformRequest, _res: Response, next: NextFunction) {
    const header = req.headers.authorization ?? "";
    const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    if (!token) return next(unauthenticated("Missing access token."));

    try {
        const { data, error } = await supabaseAdmin.auth.getUser(token);
        if (error && isAuthInfraError(error)) {
            return next(serviceUnavailable("Authentication is temporarily unavailable. Please try again."));
        }
        if (error || !data.user) return next(unauthenticated("Invalid or expired access token."));
        req.loginId = data.user.id;
        next();
    } catch (err) {
        next(isAuthInfraError(err)
            ? serviceUnavailable("Authentication is temporarily unavailable. Please try again.")
            : err);
    }
}

/** Claims of a token that Supabase has ALREADY verified. Never for an unverified one. */
function claims(authorization: string | undefined): { aal?: unknown; amr?: unknown } {
    try {
        const payload = (authorization ?? "").split(".")[1];
        return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) ?? {};
    } catch {
        return {};
    }
}

/** True when the token was issued after a second factor. */
export const hasSecondFactor = (authorization: string | undefined): boolean =>
    claims(authorization).aal === "aal2";

const EMAIL_LINK_METHODS = ["otp", "invite", "magiclink", "recovery"];

/** True when this session began from something sent to the person, not a password. */
export function signedInByEmailLink(authorization: string | undefined): boolean {
    const amr = claims(authorization).amr;
    return Array.isArray(amr) && amr.some((entry) => EMAIL_LINK_METHODS.includes(entry?.method));
}

/**
 * Accepting an invitation must prove control of the mailbox. Without this,
 * someone who signed up with the invitee's address before they were invited
 * could claim the invitation with their own password.
 */
export function requireEmailLink(req: PlatformRequest, _res: Response, next: NextFunction) {
    if (!signedInByEmailLink(req.headers.authorization)) {
        return next(forbidden("Open the link in your invitation email to accept it."));
    }
    next();
}

/** An active platform user. Use after requireLogin. */
export async function requirePlatformUser(req: PlatformRequest, _res: Response, next: NextFunction) {
    if (!req.loginId) return next(unauthenticated());
    try {
        const user = await whoami(req.loginId);
        if (!user) {
            console.warn("[platform] rejected: not a platform user", { userId: req.loginId });
            return next(forbidden("You do not have access to the platform console."));
        }
        req.platformUser = user;
        next();
    } catch (err) {
        next(err);
    }
}

export function requireSecondFactor(req: PlatformRequest, _res: Response, next: NextFunction) {
    if (env.platformRequireMfa && !hasSecondFactor(req.headers.authorization)) {
        return next(new AppError(403, "Two-step verification is required.", "FORBIDDEN"));
    }
    next();
}
