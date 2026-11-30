
import express from "express";
import { verifyAssetData, verifyAssetDocument } from "../controllers/verify.controller.js";
import upload from "../middleware/upload.js";

const router = express.Router();

router.get("/:tokenId", verifyAssetData);
router.post("/:tokenId/document", upload.single("file"), verifyAssetDocument);

export default router;
