
import { isAddress } from "ethers";
import { createAssetService } from "../services/asset.service.js";
import { hasValidFileSignature } from "../middleware/upload.js";

async function createAsset(req, res) {
    const file = req.file;
    const data = req.body ?? {};

    if (!file) {
        return res.status(400).json({
            success: false,
            message: "File is required",
        });
    }

    if (!hasValidFileSignature(file)) {
        return res.status(415).json({
            success: false,
            message: "Uploaded file content does not match its declared file type",
        });
    }

    if (typeof data.title !== "string" || !data.title.trim()) {
        return res.status(400).json({
            success: false,
            message: "Title is required",
        });
    }

    if (
        typeof data.walletAddress !== "string" ||
        !isAddress(data.walletAddress)
    ) {
        return res.status(400).json({
            success: false,
            message: "Valid wallet address is required",
        });
    }

    const idempotencyKey = req.get("Idempotency-Key");

    if (idempotencyKey && idempotencyKey.length > 200) {
        return res.status(400).json({
            success: false,
            message: "Idempotency-Key must not exceed 200 characters",
        });
    }

    const result = await createAssetService(
        file,
        {
            ...data,
            idempotencyKey: idempotencyKey || null,
        },
        req.user
    );

    if (result.duplicate) {
        return res.status(409).json({
            success: false,
            ...result,
        });
    }

    if (result.idempotentReplay) {
        return res.status(200).json({
            success: true,
            message: "Existing request returned",
            data: result.asset,
        });
    }

    const asset = result.asset || result;

    return res.status(asset.status === "pending_mint" ? 202 : 201).json({
        success: true,
        message: result.message || "Asset processed successfully",
        data: asset,
    });
}

export { createAsset };
