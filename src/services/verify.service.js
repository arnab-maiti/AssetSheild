import { timingSafeEqual } from "node:crypto";
import { ethers } from "ethers";

import Asset from "../models/asset.model.js";
import {
    getReadProvider,
    getAssetReadContract,
    getRegistryReadContract,
    validateNetwork,
} from "../config/blockchain.js";
import { generateHash } from "../utils/hash.js";

const TOKEN_ID_REGEX = /^\d+$/;
const SHA256_HEX_REGEX = /^[0-9a-fA-F]{64}$/;

export function isValidTokenId(tokenId) {
    if (tokenId === null || tokenId === undefined) {
        return false;
    }

    const trimmed = String(tokenId).trim();
    if (!TOKEN_ID_REGEX.test(trimmed)) {
        return false;
    }

    return BigInt(trimmed) > 0n;
}

export function normalizeSha256Hex(value) {
    if (typeof value !== "string") {
        return null;
    }

    const trimmed = value.trim();
    const bare =
        trimmed.startsWith("0x") || trimmed.startsWith("0X")
            ? trimmed.slice(2)
            : trimmed;

    if (!SHA256_HEX_REGEX.test(bare)) {
        return null;
    }

    return bare.toLowerCase();
}

export function compareHashesTimingSafe(firstHash, secondHash) {
    const normalizedFirst = normalizeSha256Hex(firstHash);
    const normalizedSecond = normalizeSha256Hex(secondHash);

    if (!normalizedFirst || !normalizedSecond) {
        return false;
    }

    const bufferFirst = Buffer.from(normalizedFirst, "hex");
    const bufferSecond = Buffer.from(normalizedSecond, "hex");

    if (bufferFirst.length !== bufferSecond.length) {
        return false;
    }

    return timingSafeEqual(bufferFirst, bufferSecond);
}

export function evaluateAssetVerificationStatus(asset, now = new Date()) {
    const status = asset?.status;

    switch (status) {
        case "active": {
            if (asset.expiry_date !== null && asset.expiry_date !== undefined) {
                const expiryDate =
                    asset.expiry_date instanceof Date
                        ? asset.expiry_date
                        : new Date(asset.expiry_date);

                if (Number.isNaN(expiryDate.getTime())) {
                    return {
                        eligible: false,
                        code: "INVALID_EXPIRY_DATE",
                        reason: "Asset expiry date is invalid",
                        status: "active",
                        httpStatus: 500,
                    };
                }

                if (expiryDate.getTime() <= now.getTime()) {
                    return {
                        eligible: false,
                        code: "ASSET_EXPIRED",
                        reason: "Asset has expired",
                        status: "expired",
                        httpStatus: 410,
                    };
                }
            }

            return {
                eligible: true,
                code: "ELIGIBLE",
                reason: null,
                status: "active",
                httpStatus: 200,
            };
        }
        case "revoked":
            return {
                eligible: false,
                code: "ASSET_REVOKED",
                reason: "Asset has been revoked",
                status: "revoked",
                httpStatus: 409,
            };
        case "expired":
            return {
                eligible: false,
                code: "ASSET_EXPIRED",
                reason: "Asset has expired",
                status: "expired",
                httpStatus: 410,
            };
        case "suspended":
            return {
                eligible: false,
                code: "ASSET_SUSPENDED",
                reason: "Asset is temporarily suspended",
                status: "suspended",
                httpStatus: 422,
            };
        case "fraud_detected":
            return {
                eligible: false,
                code: "ASSET_FRAUD_DETECTED",
                reason: "Asset is flagged for fraud and requires explicit administrative resolution",
                status: "fraud_detected",
                httpStatus: 422,
            };
        case "pending_mint":
            return {
                eligible: false,
                code: "ASSET_PENDING_MINT",
                reason: "Asset minting is pending and cannot be verified yet",
                status: "pending_mint",
                httpStatus: 422,
            };
        case "mint_failed":
            return {
                eligible: false,
                code: "ASSET_MINT_FAILED",
                reason: "Asset minting failed and cannot be verified",
                status: "mint_failed",
                httpStatus: 422,
            };
        default:
            return {
                eligible: false,
                code: "INVALID_ASSET_STATUS",
                reason: "Asset status is not eligible for verification",
                status: typeof status === "string" ? status : "unknown",
                httpStatus: 422,
            };
    }
}

function isNonexistentTokenError(error) {
    const combined = [
        error?.errorName,
        error?.shortMessage,
        error?.message,
        error?.info?.error?.message,
        error?.reason,
    ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

    return (
        combined.includes("erc721nonexistenttoken") ||
        combined.includes("invalid token id") ||
        combined.includes("owner query for nonexistent token") ||
        combined.includes("nonexistent token") ||
        combined.includes("token does not exist")
    );
}

async function findAsset(tokenId, deps = {}) {
    const AssetModel = deps.Asset ?? Asset;
    const asset = await AssetModel.findOne({
        where: { token_id: String(tokenId).trim() },
    });

    if (!asset) {
        const error = new Error("Asset not found");
        error.statusCode = 404;
        error.code = "ASSET_NOT_FOUND";
        throw error;
    }

    return asset;
}

async function performOnChainVerification(tokenIdString, deps = {}) {
    const getProviderFn = deps.getReadProvider ?? getReadProvider;
    const getAssetContractFn = deps.getAssetReadContract ?? getAssetReadContract;
    const getRegistryContractFn =
        deps.getRegistryReadContract ?? getRegistryReadContract;
    const validateNetworkFn = deps.validateNetwork ?? validateNetwork;

    let provider;
    let assetContract;

    // 1. Validate Asset contract configuration (read-only; never uses PRIVATE_KEY).
    try {
        assetContract = getAssetContractFn();
    } catch (error) {
        if (
            error?.code === "MISSING_ASSET_ADDRESS" ||
            error?.code === "INVALID_CONTRACT_ADDRESS"
        ) {
            return {
                ok: false,
                code: "INVALID_CONTRACT_ADDRESS",
                reason: "Asset contract configuration is missing or invalid",
                httpStatus: 500,
            };
        }

        if (error?.code === "MISSING_RPC_URL") {
            return {
                ok: false,
                code: "RPC_UNAVAILABLE",
                reason: "Blockchain RPC provider is not configured",
                httpStatus: 503,
            };
        }

        return {
            ok: false,
            code: "CONTRACT_UNAVAILABLE",
            reason: "Unable to initialize Asset contract for verification",
            httpStatus: 503,
        };
    }

    const assetContractAddress = String(
        assetContract.target ?? assetContract.address ?? ""
    );
    if (
        !ethers.isAddress(assetContractAddress) ||
        assetContractAddress === ethers.ZeroAddress
    ) {
        return {
            ok: false,
            code: "INVALID_CONTRACT_ADDRESS",
            reason: "Asset contract address is invalid",
            httpStatus: 500,
        };
    }

    // 2. Initialize read provider and validate Sepolia chain ID.
    try {
        provider = getProviderFn();
        await validateNetworkFn(provider);
    } catch (error) {
        if (error?.code === "WRONG_CHAIN_ID") {
            return {
                ok: false,
                code: "WRONG_CHAIN_ID",
                reason: "Connected blockchain network does not match Sepolia",
                httpStatus: 503,
            };
        }

        return {
            ok: false,
            code: "RPC_UNAVAILABLE",
            reason: "Blockchain verification service is temporarily unavailable",
            httpStatus: 503,
        };
    }

    const tokenIdBigInt = BigInt(tokenIdString);

    // 3. Verify NFT exists and read owner from the configured Asset contract.
    let owner;
    try {
        owner = await assetContract.ownerOf(tokenIdBigInt);
    } catch (error) {
        if (isNonexistentTokenError(error)) {
            return {
                ok: false,
                code: "NFT_NOT_FOUND",
                reason: "Asset NFT does not exist on-chain",
                httpStatus: 404,
            };
        }

        return {
            ok: false,
            code: "NFT_OWNER_LOOKUP_FAILED",
            reason: "Unable to verify NFT ownership on-chain",
            httpStatus: 503,
        };
    }

    if (!ethers.isAddress(owner) || owner === ethers.ZeroAddress) {
        return {
            ok: false,
            code: "NFT_NOT_FOUND",
            reason: "Asset NFT does not exist on-chain",
            httpStatus: 404,
        };
    }

    // 4. Read metadata URI from the configured Asset contract.
    let metadataURI;
    try {
        metadataURI = await assetContract.tokenURI(tokenIdBigInt);
    } catch (error) {
        if (isNonexistentTokenError(error)) {
            return {
                ok: false,
                code: "NFT_NOT_FOUND",
                reason: "Asset NFT does not exist on-chain",
                httpStatus: 404,
            };
        }

        return {
            ok: false,
            code: "RPC_UNAVAILABLE",
            reason: "Unable to read NFT metadata from the blockchain",
            httpStatus: 503,
        };
    }

    // 5. Fail-closed on-chain RevocationRegistry verification.
    let registryContract;
    try {
        registryContract = getRegistryContractFn();
    } catch (error) {
        if (error?.code === "MISSING_REGISTRY_ADDRESS") {
            return {
                ok: false,
                code: "REGISTRY_NOT_CONFIGURED",
                reason: "Revocation registry is not configured; asset cannot be verified",
                httpStatus: 503,
                revocation: {
                    checked: false,
                    status: "unavailable",
                },
            };
        }

        return {
            ok: false,
            code: "REGISTRY_UNAVAILABLE",
            reason: "Revocation registry is unavailable; asset cannot be verified",
            httpStatus: 503,
            revocation: {
                checked: false,
                status: "unavailable",
            },
        };
    }

    const registryAddress = String(
        registryContract.target ?? registryContract.address ?? ""
    );
    if (
        !ethers.isAddress(registryAddress) ||
        registryAddress === ethers.ZeroAddress
    ) {
        return {
            ok: false,
            code: "REGISTRY_UNAVAILABLE",
            reason: "Revocation registry address is invalid",
            httpStatus: 503,
            revocation: {
                checked: false,
                status: "unavailable",
            },
        };
    }

    try {
        const deployedCode = await provider.getCode(registryAddress);
        if (!deployedCode || deployedCode === "0x") {
            return {
                ok: false,
                code: "REGISTRY_NOT_DEPLOYED",
                reason: "Revocation registry contract is not deployed; asset cannot be verified",
                httpStatus: 503,
                revocation: {
                    checked: false,
                    status: "unavailable",
                },
            };
        }
    } catch {
        return {
            ok: false,
            code: "REGISTRY_UNAVAILABLE",
            reason: "Unable to reach revocation registry on-chain",
            httpStatus: 503,
            revocation: {
                checked: false,
                status: "unavailable",
            },
        };
    }

    let isRevokedOnChain;
    try {
        isRevokedOnChain = await registryContract.isRevoked(
            ethers.getAddress(assetContractAddress),
            tokenIdBigInt
        );
    } catch {
        return {
            ok: false,
            code: "REGISTRY_UNAVAILABLE",
            reason: "Unable to verify on-chain revocation status",
            httpStatus: 503,
            revocation: {
                checked: false,
                status: "unavailable",
            },
        };
    }

    if (typeof isRevokedOnChain !== "boolean") {
        return {
            ok: false,
            code: "REGISTRY_UNAVAILABLE",
            reason: "Invalid response from revocation registry",
            httpStatus: 503,
            revocation: {
                checked: false,
                status: "unavailable",
            },
        };
    }

    if (isRevokedOnChain) {
        const revocationDetails = {
            checked: true,
            revoked: true,
        };

        if (typeof registryContract.revocations === "function") {
            try {
                const record = await registryContract.revocations(
                    ethers.getAddress(assetContractAddress),
                    tokenIdBigInt
                );
                const evidenceHash = record?.evidenceHash ?? record?.[3];
                const revokedAt = record?.revokedAt ?? record?.[1];
                if (typeof evidenceHash === "string" && evidenceHash !== ethers.ZeroHash) {
                    revocationDetails.evidence_hash = evidenceHash.toLowerCase();
                }
                if (revokedAt !== undefined && revokedAt !== null && BigInt(revokedAt) > 0n) {
                    revocationDetails.revoked_at = new Date(
                        Number(BigInt(revokedAt)) * 1000
                    ).toISOString();
                }
            } catch {
                // Keep confirmed revocation outcome even if optional metadata read fails.
            }
        }

        return {
            ok: false,
            code: "ONCHAIN_REVOKED",
            reason: "Asset has been revoked on-chain",
            status: "revoked",
            httpStatus: 409,
            revocation: revocationDetails,
        };
    }

    return {
        ok: true,
        owner: ethers.getAddress(owner),
        metadataURI,
        revocation: {
            checked: true,
            revoked: false,
        },
    };
}

async function verifyAssetService(tokenId, deps = {}) {
    if (!isValidTokenId(tokenId)) {
        const error = new Error("Valid positive integer tokenId is required");
        error.statusCode = 400;
        error.code = "INVALID_TOKEN_ID";
        throw error;
    }

    const asset = deps._preloadedAsset ?? (await findAsset(tokenId, deps));
    const now = deps.now ? deps.now() : new Date();

    const statusCheck = evaluateAssetVerificationStatus(asset, now);
    if (!statusCheck.eligible) {
        return {
            verified: false,
            code: statusCheck.code,
            reason: statusCheck.reason,
            status: statusCheck.status,
            httpStatus: statusCheck.httpStatus,
            token_id: asset.token_id,
        };
    }

    if (!isValidTokenId(asset.token_id)) {
        return {
            verified: false,
            code: "MISSING_TOKEN_ID",
            reason: "Asset is missing a valid blockchain token ID",
            status: asset.status,
            httpStatus: 422,
            token_id: asset.token_id ?? null,
        };
    }

    const chainResult = await performOnChainVerification(
        String(asset.token_id).trim(),
        deps
    );
    if (!chainResult.ok) {
        return {
            verified: false,
            code: chainResult.code,
            reason: chainResult.reason,
            status: chainResult.status ?? asset.status,
            httpStatus: chainResult.httpStatus,
            token_id: asset.token_id,
            ...(chainResult.revocation
                ? { revocation: chainResult.revocation }
                : {}),
        };
    }

    if (asset.metadata_uri !== chainResult.metadataURI) {
        return {
            verified: false,
            code: "METADATA_MISMATCH",
            reason: "On-chain metadata URI does not match database record",
            status: asset.status,
            httpStatus: 422,
            token_id: asset.token_id,
            revocation: chainResult.revocation,
        };
    }

    return {
        verified: true,
        code: "VERIFIED",
        status: asset.status,
        httpStatus: 200,
        asset: {
            token_id: asset.token_id,
            title: asset.title,
            status: asset.status,
            issued_at: asset.issued_at,
            expiry_date: asset.expiry_date,
            document_hash: asset.document_hash,
        },
        blockchain: {
            owner: chainResult.owner,
            metadata_uri: chainResult.metadataURI,
            tx_hash: asset.tx_hash,
        },
        revocation: chainResult.revocation,
    };
}

async function verifyAssetDocumentService(tokenId, file, deps = {}) {
    if (!isValidTokenId(tokenId)) {
        const error = new Error("Valid positive integer tokenId is required");
        error.statusCode = 400;
        error.code = "INVALID_TOKEN_ID";
        throw error;
    }

    if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
        const error = new Error("Valid non-empty document file is required");
        error.statusCode = 400;
        error.code = "INVALID_DOCUMENT";
        throw error;
    }

    const hashFn = deps.generateHash ?? generateHash;
    const asset = await findAsset(tokenId, deps);
    const uploadedHash = normalizeSha256Hex(hashFn(file.buffer));

    if (!uploadedHash) {
        const error = new Error("Unable to compute a valid document SHA-256 hash");
        error.statusCode = 400;
        error.code = "INVALID_DOCUMENT_HASH";
        throw error;
    }

    const storedHash = normalizeSha256Hex(asset.document_hash);
    if (!storedHash) {
        return {
            verified: false,
            document_match: false,
            code: "INVALID_STORED_HASH",
            reason: "Stored asset document hash is missing or invalid",
            status: asset.status,
            httpStatus: 500,
            token_id: asset.token_id,
        };
    }

    const documentMatch = compareHashesTimingSafe(uploadedHash, storedHash);

    // Always run full DB status, expiry, NFT, and RevocationRegistry verification.
    // A matching document hash alone must never make an invalid asset verifiable.
    const assetVerification = await verifyAssetService(tokenId, {
        ...deps,
        _preloadedAsset: asset,
    });

    if (!assetVerification.verified) {
        return {
            verified: false,
            document_match: documentMatch,
            code: assetVerification.code,
            reason: assetVerification.reason,
            status: assetVerification.status,
            httpStatus: assetVerification.httpStatus,
            stored_hash: storedHash,
            uploaded_hash: uploadedHash,
            token_id: asset.token_id,
            ...(assetVerification.revocation
                ? { revocation: assetVerification.revocation }
                : {}),
        };
    }

    if (!documentMatch) {
        return {
            verified: false,
            document_match: false,
            code: "DOCUMENT_HASH_MISMATCH",
            reason: "Uploaded document hash does not match stored asset hash",
            status: assetVerification.status,
            httpStatus: 422,
            stored_hash: storedHash,
            uploaded_hash: uploadedHash,
            token_id: asset.token_id,
            revocation: assetVerification.revocation,
        };
    }

    return {
        verified: true,
        document_match: true,
        code: "VERIFIED",
        status: assetVerification.status,
        httpStatus: 200,
        stored_hash: storedHash,
        uploaded_hash: uploadedHash,
        token_id: asset.token_id,
        asset: assetVerification.asset,
        blockchain: assetVerification.blockchain,
        revocation: assetVerification.revocation,
    };
}

export {
    verifyAssetService,
    verifyAssetDocumentService,
};
