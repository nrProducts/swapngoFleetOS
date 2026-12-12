import type { NextFunction, Request, RequestHandler, Response } from "express";
import { runWithTenant } from "../common/tenantContext";

/**
 * Puts the request's client back after a middleware that reads the body from
 * the socket (multer). Its callback runs from a stream event, outside the
 * context requireAuth set up, so the handlers after it would see no client.
 * The client is read from req.user, which requireAuth filled from the login.
 */
export function keepTenant(upload: RequestHandler): RequestHandler {
    return (req: Request, res: Response, next: NextFunction) => {
        const tenantId = (req as Request & { user?: { tenantId?: string } }).user?.tenantId;
        upload(req, res, (err?: unknown) => {
            if (err || !tenantId) return next(err as Error | undefined);
            runWithTenant(tenantId, () => next());
        });
    };
}
