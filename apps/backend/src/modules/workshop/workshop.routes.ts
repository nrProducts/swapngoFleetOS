// Spare parts and job cards (admin app), under the "maintenance" permission.
import { Router } from "express";
import { AuthedRequest, requireAuth } from "../../middleware/auth.middleware";
import { requireAction } from "../../middleware/authorize.middleware";
import { validate, validatedQuery } from "../../middleware/validate.middleware";
import { asyncHandler } from "../../common/asyncHandler";
import * as service from "./workshop.service";
import * as v from "./workshop.validation";

const view = requireAction("maintenance", "view");
const create = requireAction("maintenance", "create");
const edit = requireAction("maintenance", "edit");
const id = (req: AuthedRequest) => req.params.id as string;

export const partsRouter = Router();
partsRouter.use(requireAuth);

partsRouter.get("/", view, asyncHandler(async (req: AuthedRequest, res) => {
    res.json(await service.listParts(req.user!));
}));
partsRouter.post("/", create, validate({ body: v.newPartBody }), asyncHandler(async (req: AuthedRequest, res) => {
    res.status(201).json(await service.createPart(req.user!, req.body));
}));
partsRouter.patch("/:id", edit, validate({ params: v.idParam, body: v.partBody }),
    asyncHandler(async (req: AuthedRequest, res) => {
        res.json(await service.updatePart(req.user!, id(req), req.body));
    }));
partsRouter.post("/:id/movements", edit, validate({ params: v.idParam, body: v.movementBody }),
    asyncHandler(async (req: AuthedRequest, res) => {
        await service.moveStock(req.user!, id(req), req.body);
        res.status(204).end();
    }));

export const jobCardsRouter = Router();
jobCardsRouter.use(requireAuth);

jobCardsRouter.get("/", view, validate({ query: v.jobCardQuery }), asyncHandler(async (req: AuthedRequest, res) => {
    res.json(await service.listJobCards(req.user!, validatedQuery<{ status: string }>(req).status));
}));
jobCardsRouter.post("/", create, validate({ body: v.jobCardBody }), asyncHandler(async (req: AuthedRequest, res) => {
    res.status(201).json(await service.createJobCard(req.user!, req.body));
}));
jobCardsRouter.patch("/:id", edit, validate({ params: v.idParam, body: v.jobCardPatch }),
    asyncHandler(async (req: AuthedRequest, res) => {
        await service.updateJobCard(req.user!, id(req), req.body);
        res.status(204).end();
    }));
jobCardsRouter.post("/:id/approve", edit, validate({ params: v.idParam }),
    asyncHandler(async (req: AuthedRequest, res) => {
        await service.approveJobCard(req.user!, id(req));
        res.status(204).end();
    }));
jobCardsRouter.post("/:id/cancel", edit, validate({ params: v.idParam }),
    asyncHandler(async (req: AuthedRequest, res) => {
        await service.cancelJobCard(req.user!, id(req));
        res.status(204).end();
    }));
jobCardsRouter.post("/:id/complete", edit, validate({ params: v.idParam, body: v.completeBody }),
    asyncHandler(async (req: AuthedRequest, res) => {
        await service.completeJobCard(req.user!, id(req), req.body.bill_rider);
        res.status(204).end();
    }));
