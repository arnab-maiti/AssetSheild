import {
    isValidTokenId,
    verifyAssetService,
    verifyAssetDocumentService,
} from "../services/verify.service.js";

function sendVerificationResponse(res, result) {
    const { httpStatus, ...publicData } = result;
    const statusCode =
        typeof httpStatus === "number"
            ? httpStatus
            : result.verified
              ? 200
              : 422;

    return res.status(statusCode).json({
        success: Boolean(result.verified),
        data: publicData,
    });
}

async function verifyAssetData(req, res) {
    const { tokenId } = req.params;

    if (!isValidTokenId(tokenId)) {
        return res.status(400).json({
            success: false,
            message: "Valid positive integer tokenId is required",
        });
    }

    const result = await verifyAssetService(tokenId);
    return sendVerificationResponse(res, result);
}

async function verifyAssetDocument(req, res) {
    const { tokenId } = req.params;

    if (!isValidTokenId(tokenId)) {
        return res.status(400).json({
            success: false,
            message: "Valid positive integer tokenId is required",
        });
    }

    if (
        !req.file ||
        !Buffer.isBuffer(req.file.buffer) ||
        req.file.buffer.length === 0
    ) {
        return res.status(400).json({
            success: false,
            message: "Valid non-empty document file is required",
        });
    }

    const result = await verifyAssetDocumentService(tokenId, req.file);
    return sendVerificationResponse(res, result);
}

export {
    verifyAssetData,
    verifyAssetDocument,
};
