// A client's own plan in the admin app, and sending proof of payment for it.
// Open even after the trial has ended (see auth.middleware.ts).
import { Request, Router } from "express";
import multer from "multer";
import { z } from "zod";
import { AuthedRequest, requireAuth } from "../../middleware/auth.middleware";
import { requireAdmin, requireStaff } from "../../middleware/authorize.middleware";
import { validate } from "../../middleware/validate.middleware";
import { asyncHandler } from "../../common/asyncHandler";
import * as service from "./subscription.service";

const receiptUpload = multer({
    storage: multer.memoryStorage(),
    // Matches the saas-receipts bucket's file_size_limit.
    limits: { fileSize: 5 * 1024 * 1024, files: 1 },
});

export const paymentBody = z.object({
    plan_key: z.string().trim().min(1, "Choose a plan."),
    vehicle_count: z.coerce.number().int().positive("Enter how many vehicles.").max(1_000_000),
    amount: z.coerce.number().positive("Enter the amount you paid.").max(100_000_000),
    reference: z.string().trim().max(60).default(""),
});

const router = Router();
router.use(requireAuth);

router.get("/", requireStaff, asyncHandler(async (req: AuthedRequest, res) => {
    res.json(await service.getSubscription(req.user!));
}));

router.post("/payments", requireAdmin, receiptUpload.single("receipt"), validate({ body: paymentBody }),
    asyncHandler(async (req: AuthedRequest, res) => {
        await service.submitPayment(req.user!, req.body, (req as Request).file?.buffer);
        res.status(201).json({ ok: true });
    }));

export default router;
