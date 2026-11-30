
import {
    verifyAssetService,
    verifyAssetDocumentService,
} from "../services/verify.service.js";

async function verifyAssetData(req, res) {
    const { tokenId } = req.params;

    if (!/^\d+$/.test(tokenId || "")) {
        return res.status(400).json({
            success: false,
            message: "Valid tokenId is required",
        });
    }

    const result = await verifyAssetService(tokenId);

    return res.status(200).json({
        success: true,
        data: result,
    });
}

async function verifyAssetDocument(req, res) {
    const { tokenId } = req.params;

    if (!/^\d+$/.test(tokenId || "")) {
        return res.status(400).json({
            success: false,
            message: "Valid tokenId is required",
        });
    }

    if (!req.file) {
        return res.status(400).json({
            success: false,
            message: "Document file is required",
        });
    }

    const result = await verifyAssetDocumentService(tokenId, req.file);

    return res.status(200).json({
        success: true,
        data: result,
    });
}

export {
    verifyAssetData,
    verifyAssetDocument,
};
