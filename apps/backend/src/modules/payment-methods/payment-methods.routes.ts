// A company's payment methods and the riders' payment claims.
import { Router } from "express";
import { AuthedRequest, requireAuth } from "../../middleware/auth.middleware";
import { requireAction, requireAdmin, requireKycVerified, requireRole } from "../../middleware/authorize.middleware";
import { validate, validatedQuery } from "../../middleware/validate.middleware";
import { asyncHandler } from "../../common/asyncHandler";
import * as service from "./payment-methods.service";
import * as v from "./payment-methods.validation";

const router = Router();
router.use(requireAuth);

router.get("/", asyncHandler(async (req: AuthedRequest, res) => {
    res.json(await service.getSettings(req.user!));
}));
router.put("/", requireAdmin, validate({ body: v.settingsBody }), asyncHandler(async (req: AuthedRequest, res) => {
    res.json(await service.saveSettings(req.user!, req.body));
}));

router.get("/claims/mine", asyncHandler(async (req: AuthedRequest, res) => {
    res.json(await service.listMyClaims(req.user!));
}));
router.post("/claims", requireRole("rider"), validate({ body: v.claimBody }),
    // Booking needs a verified rider, as it does when paying online.
    (req: AuthedRequest, res, next) => (req.body.booking ? requireKycVerified(req, res, next) : next()),
    asyncHandler(async (req: AuthedRequest, res) => {
        res.status(201).json(await service.submitClaim(req.user!, req.body));
    }));

router.get("/claims", requireAction("payments", "view"), validate({ query: v.claimQuery }),
    asyncHandler(async (req: AuthedRequest, res) => {
        res.json(await service.listClaims(req.user!, validatedQuery<{ status: string }>(req).status));
    }));
// Confirming money uses the same grant as recording cash at the hub.
router.post("/claims/:id/confirm", requireAction("payments", "refund"), validate({ params: v.idParam }),
    asyncHandler(async (req: AuthedRequest, res) => {
        res.json(await service.confirmClaim(req.user!, req.params.id as string));
    }));
router.post("/claims/:id/reject", requireAction("payments", "refund"),
    validate({ params: v.idParam, body: v.rejectBody }),
    asyncHandler(async (req: AuthedRequest, res) => {
        res.json(await service.rejectClaim(req.user!, req.params.id as string, req.body.reason));
    }));

export default router;
