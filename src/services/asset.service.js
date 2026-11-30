
import { UniqueConstraintError } from "sequelize";
import sequelize from "../config/db.js";

import { mintNFT } from "../config/blockchain.js";
import Asset from "../models/asset.model.js";
import { generateHash } from "../utils/hash.js";
import {
    uploadFileToIPFS,
    uploadMetadataToIPFS,
} from "../utils/ipfs.js";
import { createAssetEvent } from "./event.service.js";

function createError(message, statusCode) {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
}

async function createAssetService(file, data, authority) {
    if (!authority?.id || authority.role !== "ISSUER") {
        throw createError("Authenticated issuer required", 403);
    }

    const documentHash = generateHash(file.buffer);
    const idempotencyKey = data.idempotencyKey || null;

    if (idempotencyKey) {
        const previous = await Asset.findOne({
            where: { idempotency_key: idempotencyKey },
        });

        if (previous) {
            if (previous.document_hash !== documentHash) {
                throw createError(
                    "Idempotency key was already used for another document",
                    409
                );
            }

            return {
                asset: previous,
                idempotentReplay: true,
            };
        }
    }

    const existing = await Asset.findOne({
        where: { document_hash: documentHash },
    });

    if (existing) {
        await createAssetEvent({
            asset_id: existing.id,
            event_type: "duplicate_detected",
            performed_by: authority.id,
            metadata: {
                document_hash: documentHash,
                original_asset_id: existing.id,
            },
        });

        return {
            duplicate: true,
            asset_id: existing.id,
            message: "Duplicate document detected",
        };
    }

    const fileUrl = await uploadFileToIPFS(file);

    const metadata = {
        name: data.title.trim(),
        description: data.description || "Asset Verification Document",
        document_hash: documentHash,
        file_url: fileUrl,
        issuer: authority.name,
        issuer_id: authority.id,
        timestamp: new Date().toISOString(),
    };

    const metadataURI = await uploadMetadataToIPFS(metadata);

    let asset;

    try {
        await sequelize.transaction(async (transaction) => {
            asset = await Asset.create({
                title: data.title.trim(),
                description: data.description || null,
                owner_name: data.ownerName || data.owner_name || null,
                document_hash: documentHash,
                ipfs_url: fileUrl,
                metadata_uri: metadataURI,
                issued_by: authority.id,
                issued_at: new Date(),
                expiry_date: data.expiryDate || data.expiry_date || null,
                status: "pending_mint",
                idempotency_key: idempotencyKey,
                mint_attempts: 1,
                mint_started_at: new Date(),
            }, { transaction });

            await createAssetEvent({
                asset_id: asset.id,
                event_type: "asset_registered",
                performed_by: authority.id,
                metadata: {
                    document_hash: documentHash,
                    metadata_uri: metadataURI,
                },
            }, transaction);
        });
    } catch (error) {
        if (error instanceof UniqueConstraintError) {
            const duplicate = await Asset.findOne({
                where: { document_hash: documentHash },
            });

            if (duplicate) {
                return {
                    duplicate: true,
                    asset_id: duplicate.id,
                    message: "Duplicate document detected",
                };
            }
        }

        throw error;
    }

    try {
        const result = await mintNFT(
            data.walletAddress,
            metadataURI,
            {
                onBroadcast: async (txHash) => {
                    asset.tx_hash = txHash;
                    await asset.save();
                },
            }
        );

        await sequelize.transaction(async (transaction) => {
            asset.token_id = result.tokenId;
            asset.tx_hash = result.txHash;
            asset.status = "active";
            asset.mint_confirmed_at = new Date();
            asset.mint_error = null;

            await asset.save({ transaction });

            await createAssetEvent({
                asset_id: asset.id,
                event_type: "asset_minted",
                performed_by: authority.id,
                metadata: {
                    token_id: result.tokenId,
                    transaction_hash: result.txHash,
                    block_number: result.blockNumber,
                },
            }, transaction);
        });

        return asset;
    } catch (error) {
        asset.mint_error = error.message;

        if (error.transactionHash) {
            asset.tx_hash = error.transactionHash;
        }

        // Only mark failed when there is no uncertain broadcast transaction.
        if (!asset.tx_hash) {
            asset.status = "mint_failed";
        }

        await asset.save();

        await createAssetEvent({
            asset_id: asset.id,
            event_type: asset.tx_hash
                ? "mint_confirmation_pending"
                : "mint_failed",
            performed_by: authority.id,
            metadata: {
                transaction_hash: asset.tx_hash,
                error: error.message,
            },
        });

        if (asset.tx_hash) {
            return {
                asset,
                message: "Transaction submitted; confirmation is pending",
            };
        }

        throw error;
    }
}

export { createAssetService };
