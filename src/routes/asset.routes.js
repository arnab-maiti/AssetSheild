import express from "express";
import { createAsset } from "../controllers/asset.controller.js";
import upload from "../middleware/upload.js";
import {
    authenticate,
    requireRole,
} from "../middleware/auth.middleware.js";

const router = express.Router();

router.post(
    "/",
    authenticate,
    requireRole("ISSUER"),
    upload.single("file"),
    createAsset
);

export default router;