import { Op } from "sequelize";
import Asset from "../models/asset.model.js";
import AssetEvent from "../models/assetEvent.model.js";
import BlockchainOutbox from "../models/blockchainOutbox.model.js";
import { allowedStatuses } from "../utils/status.js";

const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PUBLIC_ASSET_ATTRIBUTES = [
    "id",
    "title",
    "description",
    "owner_name",
    "document_hash",
    "ipfs_url",
    "metadata_uri",
    "status",
    "issued_by",
    "issued_at",
    "expiry_date",
    "token_id",
    "tx_hash",
    "is_duplicate",
    "verification_url",
    "created_at",
    "mint_attempts",
    "mint_confirmed_at",
];

function parsePagination(query) {
    const rawPage = query.page === undefined ? 1 : Number(query.page);
    const rawLimit = query.limit === undefined ? 20 : Number(query.limit);

    if (!Number.isInteger(rawPage) || rawPage < 1 || rawPage > 10000) {
        const error = new Error("Query parameter 'page' must be a positive integer");
        error.statusCode = 400;
        throw error;
    }

    if (!Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > 100) {
        const error = new Error("Query parameter 'limit' must be an integer between 1 and 100");
        error.statusCode = 400;
        throw error;
    }

    return {
        page: rawPage,
        limit: rawLimit,
        offset: (rawPage - 1) * rawLimit,
    };
}

export async function listAssets(req, res) {
    if (!req.user || !["ADMIN", "ISSUER"].includes(req.user.role)) {
        return res.status(403).json({
            success: false,
            message: "You do not have permission to list assets",
        });
    }

    const { page, limit, offset } = parsePagination(req.query ?? {});
    const where = {};

    // Scope non-ADMIN issuers to their own issued assets.
    if (req.user.role !== "ADMIN") {
        where.issued_by = req.user.id;
    }

    const rawStatus =
        typeof req.query?.status === "string" ? req.query.status.trim() : "";
    if (rawStatus && rawStatus !== "all") {
        if (!allowedStatuses.includes(rawStatus)) {
            return res.status(400).json({
                success: false,
                message: `Invalid status filter: ${rawStatus}`,
            });
        }
        where.status = rawStatus;
    }

    const rawSearch =
        typeof req.query?.search === "string" ? req.query.search.trim() : "";
    if (rawSearch) {
        if (rawSearch.length > 128) {
            return res.status(400).json({
                success: false,
                message: "Search query must not exceed 128 characters",
            });
        }

        const likeTerm = `%${rawSearch}%`;
        const searchConditions = [
            { title: { [Op.iLike]: likeTerm } },
            { token_id: { [Op.iLike]: likeTerm } },
            { document_hash: { [Op.iLike]: likeTerm } },
            { owner_name: { [Op.iLike]: likeTerm } },
        ];

        if (UUID_REGEX.test(rawSearch)) {
            searchConditions.push({ id: rawSearch.toLowerCase() });
        }

        where[Op.or] = searchConditions;
    }

    const result = await Asset.findAndCountAll({
        where,
        attributes: PUBLIC_ASSET_ATTRIBUTES,
        order: [["created_at", "DESC"]],
        limit,
        offset,
    });

    const total = Number(result.count) || 0;
    const totalPages = Math.max(1, Math.ceil(total / limit));

    return res.status(200).json({
        success: true,
        data: {
            items: result.rows,
            pagination: {
                page,
                limit,
                total,
                totalPages,
            },
        },
    });
}

export async function getAssetById(req, res) {
    if (!req.user || !["ADMIN", "ISSUER"].includes(req.user.role)) {
        return res.status(403).json({
            success: false,
            message: "You do not have permission to view asset details",
        });
    }

    const { id } = req.params;
    if (typeof id !== "string" || !UUID_REGEX.test(id.trim())) {
        return res.status(400).json({
            success: false,
            message: "Valid asset UUID is required",
        });
    }

    const asset = await Asset.findByPk(id.trim().toLowerCase(), {
        attributes: PUBLIC_ASSET_ATTRIBUTES,
    });

    if (!asset) {
        return res.status(404).json({
            success: false,
            message: "Asset not found",
        });
    }

    if (req.user.role !== "ADMIN" && asset.issued_by !== req.user.id) {
        return res.status(403).json({
            success: false,
            message: "You do not have permission to view this asset",
        });
    }

    const [events, outboxEvents] = await Promise.all([
        AssetEvent.findAll({
            where: { asset_id: asset.id },
            attributes: ["id", "asset_id", "event_type", "performed_by", "metadata", "created_at"],
            order: [["created_at", "DESC"]],
            limit: 50,
        }),
        BlockchainOutbox.findAll({
            where: { asset_id: asset.id },
            attributes: [
                "id",
                "event_type",
                "dedupe_key",
                "status",
                "attempts",
                "last_error",
                "created_at",
                "updated_at",
                "processed_at",
            ],
            order: [["created_at", "DESC"]],
            limit: 10,
        }).catch(() => []),
    ]);

    return res.status(200).json({
        success: true,
        data: {
            asset,
            events,
            outbox: outboxEvents,
        },
    });
}
