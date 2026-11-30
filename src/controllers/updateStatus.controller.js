import { updateAssetStatusService } from "../services/updateStatus.service.js";

async function updateAssetStatusController(req, res) {
    const { id } = req.params;
    const { newStatus } = req.body;

    if (typeof newStatus !== "string" || !newStatus.trim()) {
        return res.status(400).json({
            success: false,
            message: "New status is required",
        });
    }

    const updatedAsset = await updateAssetStatusService(
        id,
        newStatus,
        req.user
    );

    return res.status(200).json({
        success: true,
        message: "Asset status updated successfully",
        data: updatedAsset,
    });
}

export { updateAssetStatusController };