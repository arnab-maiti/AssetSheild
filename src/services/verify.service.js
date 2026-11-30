
import Asset from "../models/asset.model.js";
import { verifyOnChain } from "../config/blockchain.js";
import { generateHash } from "../utils/hash.js";

async function findAsset(tokenId) {
    const asset = await Asset.findOne({
        where: { token_id: String(tokenId) },
    });

    if (!asset) {
        const error = new Error("Asset not found");
        error.statusCode = 404;
        throw error;
    }

    return asset;
}

async function verifyAssetService(tokenId) {
    const asset = await findAsset(tokenId);

    if (asset.status !== "active") {
        return {
            verified: false,
            reason: "Asset is not active",
            status: asset.status,
        };
    }

    if (asset.expiry_date && new Date(asset.expiry_date) < new Date()) {
        return {
            verified: false,
            reason: "Asset expired",
            status: asset.status,
        };
    }

    const chain = await verifyOnChain(tokenId);

    if (asset.metadata_uri !== chain.metadataURI) {
        return {
            verified: false,
            reason: "Metadata mismatch",
        };
    }

    return {
        verified: true,
        asset: {
            token_id: asset.token_id,
            title: asset.title,
            status: asset.status,
            issued_at: asset.issued_at,
            expiry_date: asset.expiry_date,
            document_hash: asset.document_hash,
        },
        blockchain: {
            owner: chain.owner,
            metadata_uri: chain.metadataURI,
            tx_hash: asset.tx_hash,
        },
    };
}

async function verifyAssetDocumentService(tokenId, file) {
    if (!file?.buffer) {
        const error = new Error("Document file is required");
        error.statusCode = 400;
        throw error;
    }

    const asset = await findAsset(tokenId);
    const uploadedHash = generateHash(file.buffer);

    return {
        verified: uploadedHash === asset.document_hash,
        document_match: uploadedHash === asset.document_hash,
        stored_hash: asset.document_hash,
        uploaded_hash: uploadedHash,
        token_id: asset.token_id,
    };
}

export {
    verifyAssetService,
    verifyAssetDocumentService,
};
