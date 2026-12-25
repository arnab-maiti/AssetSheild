import Asset from "../models/asset.model.js";
import sequelize from "../config/db.js";
import { createAssetEvent } from "./event.service.js";
import { allowedStatuses, allowedTransitions } from "../utils/status.js";

async function updateAssetStatusService(id, newStatus, authority) {
    if (!authority || authority.role !== "ADMIN") {
        throw new Error("Only administrators can update asset status");
    }

    if (!allowedStatuses.includes(newStatus)) {
        throw new Error(`Invalid status: ${newStatus}`);
    }

    if (newStatus === "revoked") {
        const error = new Error(
            "Direct transition to revoked is not allowed; use POST /api/assets/:id/revoke with an evidenceHash"
        );
        error.statusCode = 409;
        throw error;
    }

    return sequelize.transaction(async (transaction) => {
        const asset = await Asset.findByPk(id, {
            transaction,
            lock: transaction.LOCK.UPDATE,
        });

        if (!asset) {
            throw new Error("Asset not found");
        }

        const currentStatus = asset.status;
        const possibleTransitions = allowedTransitions[currentStatus] || [];

        if (!possibleTransitions.includes(newStatus)) {
            throw new Error(
                `Invalid status transition from ${currentStatus} to ${newStatus}`
            );
        }

        asset.status = newStatus;
        await asset.save({ transaction });

        await createAssetEvent({
            asset_id: asset.id,
            event_type: "status_updated",
            performed_by: authority.id,
            metadata: {
                old_status: currentStatus,
                new_status: newStatus,
            },
        }, transaction);

        return asset;
    });
}

export { updateAssetStatusService };