// The daily summary and list downloads for one company (admin app). Admin only:
// the downloads carry riders' phone numbers and emails.
import { Router } from "express";
import { z } from "zod";
import { AuthedRequest, requireAuth } from "../../middleware/auth.middleware";
import { requireAdmin } from "../../middleware/authorize.middleware";
import { validate, validatedQuery } from "../../middleware/validate.middleware";
import { asyncHandler } from "../../common/asyncHandler";
import * as service from "./client-reports.service";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD.");
const range = z.object({ from: day, to: day }).refine((q) => q.from <= q.to, {
    message: "The start date is after the end date.",
    path: ["from"],
});
const listParam = z.object({ list: z.enum(["riders", "bookings", "payments"]) });

const router = Router();
router.use(requireAuth, requireAdmin);

router.get("/summary", validate({ query: range }), asyncHandler(async (req: AuthedRequest, res) => {
    const { from, to } = validatedQuery<{ from: string; to: string }>(req);
    res.json(await service.summary(req.user!, from, to));
}));
router.get("/lists/:list", validate({ params: listParam, query: range }),
    asyncHandler(async (req: AuthedRequest, res) => {
        const { from, to } = validatedQuery<{ from: string; to: string }>(req);
        res.json(await service.list(req.user!, req.params.list as service.ListName, from, to));
    }));

export default router;
