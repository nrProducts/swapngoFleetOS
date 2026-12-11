// Super Admin API, mounted at /api/v1/platform. Used only by apps/super-admin.
import { NextFunction, Request, Response, Router } from "express";
import multer from "multer";
import { asyncHandler } from "../../common/asyncHandler";
import { badRequest } from "../../common/AppError";
import { paginate } from "../../common/pagination";
import { env } from "../../config/env";
import { validate, validatedQuery } from "../../middleware/validate.middleware";
import {
    PlatformRequest,
    requireEmailLink,
    requireLogin,
    requirePlatformUser,
    requireSecondFactor,
} from "../../middleware/platform.middleware";
import * as service from "./platform.service";
import * as schema from "./platform.validation";

const router = Router();

const upload = multer({
    storage: multer.memoryStorage(),
    // Matches the client-branding bucket's file_size_limit.
    limits: { fileSize: 1024 * 1024, files: 1 },
});

/** Wraps an async handler that returns the response body. */
const reply = (
    work: (req: PlatformRequest) => Promise<unknown>,
    status = 200,
) =>
    asyncHandler(async (req: Request, res: Response, _next: NextFunction) => {
        const body = await work(req as PlatformRequest);
        if (body === undefined || body === null) res.status(204).end();
        else res.status(status).json(body);
    });

const actor = (req: PlatformRequest) => req.platformUser!.id;
const id = (req: PlatformRequest) => req.params.id as string;
const key = (req: PlatformRequest) => req.params.key as string;

router.use(requireLogin);

// A new client administrator confirming their invitation. Not a platform user.
router.post("/invitations/accept", requireEmailLink, reply(async (req) => ({
    accepted: await service.acceptInvitations(req.loginId!),
})));

router.use(requirePlatformUser);

// Answers before the second factor, so the console can ask for it.
router.get("/me", reply(async (req) => ({
    ...req.platformUser,
    mfa_required: env.platformRequireMfa,
})));

router.use(requireSecondFactor);

router.get("/dashboard", reply(() => service.dashboard()));

router.get("/clients", validate({ query: schema.clientListQuery }), reply(async (req) => {
    const q = validatedQuery<Parameters<typeof service.listClients>[0]>(req);
    const { rows, total } = await service.listClients(q);
    return paginate(rows, total, q);
}));

router.get("/clients/slug-available", validate({ query: schema.slugQuery }), reply(async (req) => ({
    available: !(await service.slugTaken(validatedQuery<{ slug: string }>(req).slug)),
})));

router.post("/clients", validate({ body: schema.createClientSchema }),
    reply((req) => service.createClient(actor(req), req.body), 201));

router.get("/clients/:id", validate({ params: schema.idParams }),
    reply((req) => service.getClient(id(req))));

router.patch("/clients/:id", validate({ params: schema.idParams, body: schema.updateClientSchema }),
    reply((req) => service.updateClient(actor(req), id(req), req.body)));

router.post("/clients/:id/suspend", validate({ params: schema.idParams, body: schema.suspendSchema }),
    reply((req) => service.setClientStatus(actor(req), id(req), true, req.body.reason)));

router.post("/clients/:id/reactivate", validate({ params: schema.idParams }),
    reply((req) => service.setClientStatus(actor(req), id(req), false, null)));

router.post("/clients/:id/invite", validate({ params: schema.idParams }),
    reply((req) => service.resendInvitation(id(req))));

router.post("/clients/:id/admins", validate({ params: schema.idParams, body: schema.addAdminSchema }),
    reply((req) => service.addClientAdmin(actor(req), id(req), req.body), 201));

router.put("/clients/:id/branding/:kind", validate({ params: schema.brandingParams }),
    upload.single("file"),
    reply(async (req) => {
        const file = (req as Request).file;
        if (!file) throw badRequest("Choose an image to upload.");
        return service.setBranding(actor(req), id(req), req.params.kind as "logo" | "icon", file.buffer);
    }));

router.get("/clients/:id/audit", validate({ params: schema.idParams, query: schema.auditQuery }),
    reply(async (req) => {
        const q = validatedQuery<{ page: number; pageSize: number }>(req);
        const { rows, total } = await service.listAudit(q, id(req));
        return paginate(rows, total, q);
    }));

router.post("/clients/:id/invoices", validate({ params: schema.idParams, body: schema.invoiceSchema }),
    reply(async (req) => ({ id: await service.createInvoice(actor(req), id(req), req.body) }), 201));

router.get("/plans", reply(() => service.listPlans()));

router.put("/plans/:key", validate({ params: schema.keyParams, body: schema.planSchema }),
    reply((req) => service.savePlan(actor(req), key(req), req.body)));

router.get("/features", reply(() => service.listFeatures()));

router.patch("/features/:key", validate({ params: schema.keyParams, body: schema.featureSchema }),
    reply((req) => service.saveFeature(actor(req), key(req), req.body)));

router.get("/invoices", validate({ query: schema.invoiceListQuery }), reply(async (req) => {
    const q = validatedQuery<Parameters<typeof service.listInvoices>[0]>(req);
    const { rows, total } = await service.listInvoices(q);
    return paginate(rows, total, q);
}));

router.patch("/invoices/:id", validate({ params: schema.idParams, body: schema.invoiceStatusSchema }),
    reply((req) => service.setInvoiceStatus(actor(req), id(req), req.body)));

// --- how clients pay Swapngo --------------------------------------------------

router.get("/payment-settings", reply(() => service.getPaymentSettings()));

router.put("/payment-settings", validate({ body: schema.paymentSettingsSchema }),
    reply((req) => service.savePaymentSettings(actor(req), req.body)));

router.put("/payment-settings/qr", upload.single("file"), reply(async (req) => {
    const file = (req as Request).file;
    if (!file) throw badRequest("Choose an image to upload.");
    return service.setPaymentQr(actor(req), file.buffer);
}));

router.delete("/payment-settings/qr", reply((req) => service.removePaymentQr(actor(req))));

router.get("/upgrades", validate({ query: schema.upgradeListQuery }), reply(async (req) => {
    const q = validatedQuery<Parameters<typeof service.listUpgrades>[0]>(req);
    const { rows, total } = await service.listUpgrades(q);
    return paginate(rows, total, q);
}));

router.post("/upgrades/:id/decision",
    validate({ params: schema.idParams, body: schema.upgradeDecisionSchema }),
    reply((req) => service.decideUpgrade(actor(req), id(req), req.body.approve, req.body.reason ?? null)));

router.get("/audit", validate({ query: schema.auditQuery }), reply(async (req) => {
    const q = validatedQuery<{ page: number; pageSize: number }>(req);
    const { rows, total } = await service.listAudit(q);
    return paginate(rows, total, q);
}));

export default router;
