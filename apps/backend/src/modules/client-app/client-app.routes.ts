// What a company shows in its riders' app: up to three home banners.
import { Request, Router } from "express";
import { z } from "zod";
import { AuthedRequest, requireAuth } from "../../middleware/auth.middleware";
import { requireAdmin } from "../../middleware/authorize.middleware";
import { validate } from "../../middleware/validate.middleware";
import { asyncHandler } from "../../common/asyncHandler";
import { badRequest } from "../../common/AppError";
import { imageUpload } from "../../common/clientImages";
import * as service from "./client-app.service";

const slotParam = z.object({ slot: z.coerce.number().int().min(1).max(3) });

const router = Router();
router.use(requireAuth);

router.get("/", asyncHandler(async (req: AuthedRequest, res) => {
    res.json(await service.listBanners(req.user!));
}));
router.put("/:slot", requireAdmin, validate({ params: slotParam }), imageUpload.single("file"),
    asyncHandler(async (req: AuthedRequest, res) => {
        const file = (req as Request).file;
        if (!file) throw badRequest("Choose an image to upload.");
        res.json(await service.saveBanner(req.user!, Number(req.params.slot), file.buffer));
    }));
router.delete("/:slot", requireAdmin, validate({ params: slotParam }),
    asyncHandler(async (req: AuthedRequest, res) => {
        await service.removeBanner(req.user!, Number(req.params.slot));
        res.status(204).end();
    }));

export default router;
