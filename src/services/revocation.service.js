import { UniqueConstraintError } from "sequelize";
import { ethers } from "ethers";

import sequelize from "../config/db.js";
import Asset from "../models/asset.model.js";
import BlockchainOutbox from "../models/blockchainOutbox.model.js";
import { createAssetEvent } from "./event.service.js";
import { EXPECTED_CHAIN_ID } from "../config/blockchain.js";

export const REVOCATION_OUTBOX_EVENT_TYPE = "ASSET_REVOCATION_REQUESTED";
export const REVOCATION_AUDIT_EVENT_TYPE = "asset_revocation_requested";

const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EVIDENCE_HASH_REGEX = /^0x[0-9a-fA-F]{64}$/;
const TOKEN_ID_REGEX = /^\d+$/;
const ZERO_BYTES32 = "0x" + "0".repeat(64);

export class RevocationError extends Error {
    constructor(code, message, statusCode = 400) {
        super(message);
        this.name = "RevocationError";
        this.code = code;
        this.statusCode = statusCode;
    }
}

export function normalizeAssetId(assetId) {
    if (typeof assetId !== "string") {
        throw new RevocationError(
            "INVALID_ASSET_ID",
            "Asset ID must be a valid UUID",
            400
        );
    }

    const trimmed = assetId.trim();
    if (!UUID_REGEX.test(trimmed)) {
        throw new RevocationError(
            "INVALID_ASSET_ID",
            "Asset ID must be a valid UUID",
            400
        );
    }

    return trimmed.toLowerCase();
}

export function normalizeEvidenceHash(evidenceHash) {
    if (typeof evidenceHash !== "string") {
        throw new RevocationError(
            "MISSING_EVIDENCE_HASH",
            "Evidence hash is required and must be a 0x-prefixed 32-byte hex string",
            400
        );
    }

    const trimmed = evidenceHash.trim();
    if (!trimmed) {
        throw new RevocationError(
            "MISSING_EVIDENCE_HASH",
            "Evidence hash is required and must be a 0x-prefixed 32-byte hex string",
            400
        );
    }

    if (!EVIDENCE_HASH_REGEX.test(trimmed)) {
        throw new RevocationError(
            "INVALID_EVIDENCE_HASH",
            "Evidence hash must be a 0x-prefixed 64-character hexadecimal string",
            400
        );
    }

    const normalized = trimmed.toLowerCase();
    if (normalized === ZERO_BYTES32) {
        throw new RevocationError(
            "ZERO_EVIDENCE_HASH",
            "Evidence hash cannot be the zero hash",
            400
        );
    }

    return normalized;
}

export function resolveRevocationBlockchainMetadata(overrides = {}) {
    const rawAddress = (
        overrides.assetContract ??
        process.env.ASSET_CONTRACT_ADDRESS ??
        process.env.CONTRACT_ADDRESS ??
        ""
    ).trim();

    if (!rawAddress) {
        throw new RevocationError(
            "MISSING_ASSET_CONTRACT_ADDRESS",
            "Asset contract address configuration is required for revocation",
            500
        );
    }

    if (!ethers.isAddress(rawAddress) || rawAddress === ethers.ZeroAddress) {
        throw new RevocationError(
            "INVALID_CONTRACT_ADDRESS",
            "Configured asset contract address is invalid",
            500
        );
    }

    const rawChainId = overrides.chainId ?? EXPECTED_CHAIN_ID;
    let chainId;
    try {
        chainId = BigInt(rawChainId);
    } catch {
        throw new RevocationError(
            "INVALID_CHAIN_ID",
            "Configured blockchain chain ID is invalid",
            500
        );
    }

    if (chainId <= 0n || chainId !== EXPECTED_CHAIN_ID) {
        throw new RevocationError(
            "INVALID_CHAIN_ID",
            "Blockchain chain ID must match Sepolia (11155111)",
            500
        );
    }

    return {
        assetContract: ethers.getAddress(rawAddress),
        chainId: chainId.toString(),
    };
}

function validateTokenId(rawTokenId) {
    if (rawTokenId === null || rawTokenId === undefined) {
        throw new RevocationError(
            "MISSING_TOKEN_ID",
            "Asset is missing a blockchain token ID",
            409
        );
    }

    const tokenId = String(rawTokenId).trim();
    if (!TOKEN_ID_REGEX.test(tokenId) || BigInt(tokenId) <= 0n) {
        throw new RevocationError(
            "INVALID_TOKEN_ID",
            "Asset token ID is missing or invalid for on-chain revocation",
            409
        );
    }

    return tokenId;
}

function assertRevocationEligibility(status) {
    switch (status) {
        case "active":
            return;
        case "revoked":
            throw new RevocationError(
                "ALREADY_REVOKED",
                "Asset is already revoked",
                409
            );
        case "pending_mint":
            throw new RevocationError(
                "INVALID_STATUS_FOR_REVOCATION",
                "Pending mint assets cannot be revoked through this workflow",
                409
            );
        case "mint_failed":
            throw new RevocationError(
                "INVALID_STATUS_FOR_REVOCATION",
                "Assets with failed minting cannot be revoked",
                409
            );
        case "expired":
            throw new RevocationError(
                "INVALID_STATUS_FOR_REVOCATION",
                "Expired assets cannot be revoked",
                409
            );
        case "suspended":
            throw new RevocationError(
                "INVALID_STATUS_FOR_REVOCATION",
                "Suspended assets cannot be revoked",
                409
            );
        case "fraud_detected":
            throw new RevocationError(
                "FRAUD_APPROVAL_REQUIRED",
                "Fraud-detected assets require a separate explicit administrative decision before revocation",
                409
            );
        default:
            throw new RevocationError(
                "INVALID_STATUS_FOR_REVOCATION",
                `Assets with status "${status}" are not eligible for revocation`,
                409
            );
    }
}

export function buildRevocationDedupeKey(assetId) {
    return `${REVOCATION_OUTBOX_EVENT_TYPE}:${assetId}`;
}

export async function revokeAssetService(
    assetId,
    evidenceHash,
    authority,
    deps = {}
) {
    // 1. Authorization validation before opening a database transaction.
    if (!authority || authority.role !== "ADMIN") {
        throw new RevocationError(
            "FORBIDDEN",
            "Only administrators can revoke assets",
            403
        );
    }

    if (typeof authority.id !== "string" || !UUID_REGEX.test(authority.id.trim())) {
        throw new RevocationError(
            "INVALID_ACTOR",
            "Authenticated administrator identifier is invalid",
            403
        );
    }
    const actorId = authority.id.trim().toLowerCase();

    // 2. Input and blockchain metadata validation before starting the transaction.
    const normalizedAssetId = normalizeAssetId(assetId);
    const normalizedEvidenceHash = normalizeEvidenceHash(evidenceHash);
    const { assetContract, chainId } = resolveRevocationBlockchainMetadata(
        deps.blockchainConfig
    );

    const db = deps.sequelize ?? sequelize;
    const AssetModel = deps.Asset ?? Asset;
    const OutboxModel = deps.BlockchainOutbox ?? BlockchainOutbox;
    const createEvent = deps.createAssetEvent ?? createAssetEvent;

    try {
        return await db.transaction(async (transaction) => {
            const lock = transaction?.LOCK?.UPDATE;
            const asset = await AssetModel.findByPk(normalizedAssetId, {
                transaction,
                ...(lock ? { lock } : {}),
            });

            if (!asset) {
                throw new RevocationError(
                    "ASSET_NOT_FOUND",
                    "Asset not found",
                    404
                );
            }

            assertRevocationEligibility(asset.status);

            const tokenId = validateTokenId(asset.token_id);
            const previousStatus = asset.status;
            const dedupeKey = buildRevocationDedupeKey(asset.id);

            const outboxPayload = {
                assetContract,
                tokenId,
                evidenceHash: normalizedEvidenceHash,
                chainId,
            };

            asset.status = "revoked";
            await asset.save({ transaction });

            const event = await createEvent(
                {
                    asset_id: asset.id,
                    event_type: REVOCATION_AUDIT_EVENT_TYPE,
                    performed_by: actorId,
                    metadata: {
                        old_status: previousStatus,
                        new_status: "revoked",
                        evidence_hash: normalizedEvidenceHash,
                        asset_contract: assetContract,
                        token_id: tokenId,
                        chain_id: chainId,
                        outbox_event_type: REVOCATION_OUTBOX_EVENT_TYPE,
                        dedupe_key: dedupeKey,
                    },
                },
                transaction
            );

            const outboxEvent = await OutboxModel.create(
                {
                    asset_id: asset.id,
                    event_type: REVOCATION_OUTBOX_EVENT_TYPE,
                    dedupe_key: dedupeKey,
                    payload: outboxPayload,
                    status: "pending",
                    attempts: 0,
                },
                { transaction }
            );

            return {
                asset,
                event,
                outboxEvent,
            };
        });
    } catch (error) {
        if (error instanceof RevocationError) {
            throw error;
        }

        if (
            error instanceof UniqueConstraintError ||
            error?.name === "SequelizeUniqueConstraintError" ||
            error?.original?.code === "23505" ||
            error?.parent?.code === "23505"
        ) {
            throw new RevocationError(
                "DUPLICATE_REVOCATION_EVENT",
                "A revocation request already exists for this asset",
                409
            );
        }

        throw error;
    }
}
