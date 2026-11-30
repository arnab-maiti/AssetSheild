import express from "express";
import { updateAssetStatusController } from "../controllers/updateStatus.controller.js";
import {
    authenticate,
    requireRole,
} from "../middleware/auth.middleware.js";

const router = express.Router();

router.patch(
    "/:id/status",
    authenticate,
    requireRole("ADMIN"),
    updateAssetStatusController
);

export default router;