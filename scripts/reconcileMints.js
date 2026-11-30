
import "dotenv/config";

import sequelize from "../src/config/db.js";
import Asset from "../src/models/asset.model.js";
import "./../src/models/assetEvent.model.js";

import { getMintTransactionStatus } from "../src/config/blockchain.js";
import { createAssetEvent } from "../src/services/event.service.js";

async function reconcile() {
    await sequelize.authenticate();

    const pendingAssets = await Asset.findAll({
        where: {
            status: "pending_mint",
        },
    });

    for (const asset of pendingAssets) {
        if (!asset.tx_hash) {
            console.log(`Asset ${asset.id}: no transaction hash; skipped`);
            continue;
        }

        try {
            const result = await getMintTransactionStatus(asset.tx_hash);

            if (result.status === "pending") {
                console.log(`Asset ${asset.id}: still pending`);
                continue;
            }

            if (result.status === "failed") {
                asset.status = "mint_failed";
                asset.mint_error = "Blockchain transaction reverted";
                await asset.save();

                await createAssetEvent({
                    asset_id: asset.id,
                    event_type: "mint_failed",
                    performed_by: asset.issued_by,
                    metadata: {
                        transaction_hash: asset.tx_hash,
                    },
                });

                console.log(`Asset ${asset.id}: mint failed`);
                continue;
            }

            if (!result.tokenId) {
                console.log(`Asset ${asset.id}: token ID unavailable`);
                continue;
            }

            await sequelize.transaction(async (transaction) => {
                asset.status = "active";
                asset.token_id = result.tokenId;
                asset.mint_confirmed_at = new Date();
                asset.mint_error = null;

                await asset.save({ transaction });

                await createAssetEvent({
                    asset_id: asset.id,
                    event_type: "asset_minted",
                    performed_by: asset.issued_by,
                    metadata: {
                        token_id: result.tokenId,
                        transaction_hash: asset.tx_hash,
                        reconciled: true,
                    },
                }, transaction);
            });

            console.log(`Asset ${asset.id}: mint confirmed`);
        } catch (error) {
            console.error(`Asset ${asset.id}:`, error.message);
        }
    }
}

try {
    await reconcile();
} finally {
    await sequelize.close();
}
