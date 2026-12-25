import express from "express";
import { updateAssetStatusController } from "../controllers/updateStatus.controller.js";
import { revokeAssetController } from "../controllers/revocation.controller.js";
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

router.post(
    "/:id/revoke",
    authenticate,
    requireRole("ADMIN"),
    revokeAssetController
);

export default router;