// Adding and editing hubs and vehicle models (admin app). Gated by the same
// "vehicles" permission as the fleet they describe.
import { Request, Router } from "express";
import { badRequest } from "../../common/AppError";
import { imageUpload } from "../../common/clientImages";
import { AuthedRequest, requireAuth } from "../../middleware/auth.middleware";
import { requireAction } from "../../middleware/authorize.middleware";
import { validate } from "../../middleware/validate.middleware";
import { asyncHandler } from "../../common/asyncHandler";
import * as service from "./fleet-setup.service";
import * as v from "./fleet-setup.validation";

export const hubsRouter = Router();
hubsRouter.use(requireAuth);

hubsRouter.get("/", requireAction("vehicles", "view"), asyncHandler(async (req: AuthedRequest, res) => {
    res.json(await service.listHubs(req.user!.id));
}));
hubsRouter.post("/", requireAction("vehicles", "create"), validate({ body: v.hubBody }),
    asyncHandler(async (req: AuthedRequest, res) => {
        res.status(201).json(await service.createHub(req.user!.id, req.body));
    }));
hubsRouter.patch("/:id", requireAction("vehicles", "edit"), validate({ params: v.idParam, body: v.hubBody }),
    asyncHandler(async (req: AuthedRequest, res) => {
        res.json(await service.updateHub(req.user!.id, req.params.id as string, req.body));
    }));

export const fleetModelsRouter = Router();
fleetModelsRouter.use(requireAuth);

fleetModelsRouter.get("/", requireAction("vehicles", "view"), asyncHandler(async (req: AuthedRequest, res) => {
    res.json(await service.listVehicleModels(req.user!.id));
}));
fleetModelsRouter.post("/", requireAction("vehicles", "create"), validate({ body: v.vehicleModelBody }),
    asyncHandler(async (req: AuthedRequest, res) => {
        res.status(201).json(await service.createVehicleModel(req.user!.id, req.body));
    }));
fleetModelsRouter.patch("/:id", requireAction("vehicles", "edit"),
    validate({ params: v.idParam, body: v.vehicleModelBody }),
    asyncHandler(async (req: AuthedRequest, res) => {
        res.json(await service.updateVehicleModel(req.user!.id, req.params.id as string, req.body));
    }));
fleetModelsRouter.put("/:id/photo", requireAction("vehicles", "edit"), validate({ params: v.idParam }),
    imageUpload.single("file"), asyncHandler(async (req: AuthedRequest, res) => {
        const file = (req as Request).file;
        if (!file) throw badRequest("Choose an image to upload.");
        res.json(await service.setModelPhoto(req.user!.id, req.params.id as string, file.buffer));
    }));
