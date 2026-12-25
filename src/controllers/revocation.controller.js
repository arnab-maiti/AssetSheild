import {
    revokeAssetService,
    RevocationError,
} from "../services/revocation.service.js";

async function revokeAssetController(req, res) {
    const { id } = req.params;

    if (!req.body || typeof req.body !== "object" || Array.isArray(req.body)) {
        throw new RevocationError(
            "INVALID_REQUEST_BODY",
            "Request body must be a JSON object containing evidenceHash",
            400
        );
    }

    const { evidenceHash } = req.body;

    const result = await revokeAssetService(id, evidenceHash, req.user);

    return res.status(202).json({
        success: true,
        message: "Asset revocation recorded and queued for on-chain processing",
        data: {
            asset: {
                id: result.asset.id,
                token_id: result.asset.token_id,
                status: result.asset.status,
            },
            event: {
                id: result.event.id,
                event_type: result.event.event_type,
                created_at: result.event.created_at,
            },
            outbox: {
                id: result.outboxEvent.id,
                event_type: result.outboxEvent.event_type,
                status: result.outboxEvent.status,
                dedupe_key: result.outboxEvent.dedupe_key,
            },
        },
    });
}

export { revokeAssetController };
