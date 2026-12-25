import express from "express";
import { createAsset } from "../controllers/asset.controller.js";
import {
    getAssetById,
    listAssets,
} from "../controllers/assetQuery.controller.js";
import upload from "../middleware/upload.js";
import {
    authenticate,
    requireRole,
} from "../middleware/auth.middleware.js";

const router = express.Router();

router.get(
    "/",
    authenticate,
    requireRole("ADMIN", "ISSUER"),
    listAssets
);

router.get(
    "/:id",
    authenticate,
    requireRole("ADMIN", "ISSUER"),
    getAssetById
);

router.post(
    "/",
    authenticate,
    requireRole("ISSUER"),
    upload.single("file"),
    createAsset
);

export default router;