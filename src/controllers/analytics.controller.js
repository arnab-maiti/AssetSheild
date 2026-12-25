import { Op, fn, col } from "sequelize";
import Asset from "../models/asset.model.js";
import AssetEvent from "../models/assetEvent.model.js";
import BlockchainOutbox from "../models/blockchainOutbox.model.js";
import { allowedStatuses } from "../utils/status.js";

const UUID_REGEX =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

async function attachAssetSummaries(events) {
    if (!events || events.length === 0) return [];

    const assetIds = [
        ...new Set(events.map((e) => e.asset_id).filter(Boolean)),
    ];
    if (assetIds.length === 0) return events;

    const assets = await Asset.findAll({
        where: { id: { [Op.in]: assetIds } },
        attributes: ["id", "title", "token_id", "status"],
    });

    const assetMap = new Map(assets.map((a) => [a.id, a]));

    return events.map((event) => {
        const plain = typeof event.toJSON === "function" ? event.toJSON() : event;
        const asset = assetMap.get(plain.asset_id);
        return {
            ...plain,
            asset_title: asset?.title ?? null,
            token_id: asset?.token_id ?? null,
            asset_status: asset?.status ?? null,
        };
    });
}

export async function getDashboardStats(req, res) {
    if (!req.user || !["ADMIN", "ISSUER"].includes(req.user.role)) {
        return res.status(403).json({
            success: false,
            message: "You do not have permission to view dashboard statistics",
        });
    }

    const assetWhere =
        req.user.role === "ADMIN" ? {} : { issued_by: req.user.id };

    const statusRows = await Asset.findAll({
        where: assetWhere,
        attributes: ["status", [fn("COUNT", col("id")), "count"]],
        group: ["status"],
        raw: true,
    });

    const byStatus = Object.fromEntries(allowedStatuses.map((s) => [s, 0]));
    let totalAssets = 0;

    for (const row of statusRows) {
        const count = Number(row.count) || 0;
        totalAssets += count;
        if (row.status in byStatus) {
            byStatus[row.status] = count;
        }
    }

    // Scope recent events for non-ADMIN issuers to their own assets via single query.
    let eventWhere = {};
    if (req.user.role !== "ADMIN") {
        const ownedAssets = await Asset.findAll({
            where: { issued_by: req.user.id },
            attributes: ["id"],
            raw: true,
        });
        const ownedIds = ownedAssets.map((a) => a.id);
        eventWhere = ownedIds.length > 0 ? { asset_id: { [Op.in]: ownedIds } } : { asset_id: null };
    }

    const recentRawEvents =
        eventWhere.asset_id === null
            ? []
            : await AssetEvent.findAll({
                  where: eventWhere,
                  attributes: [
                      "id",
                      "asset_id",
                      "event_type",
                      "performed_by",
                      "metadata",
                      "created_at",
                  ],
                  order: [["created_at", "DESC"]],
                  limit: 10,
              });

    const recentEvents = await attachAssetSummaries(recentRawEvents);

    let outboxSummary = null;
    if (req.user.role === "ADMIN") {
        try {
            const outboxRows = await BlockchainOutbox.findAll({
                attributes: ["status", [fn("COUNT", col("id")), "count"]],
                group: ["status"],
                raw: true,
            });
            outboxSummary = {
                pending: 0,
                processing: 0,
                completed: 0,
                failed: 0,
            };
            for (const row of outboxRows) {
                if (row.status in outboxSummary) {
                    outboxSummary[row.status] = Number(row.count) || 0;
                }
            }
        } catch {
            outboxSummary = null;
        }
    }

    return res.status(200).json({
        success: true,
        data: {
            scope: req.user.role === "ADMIN" ? "all" : "issuer_owned",
            total_assets: totalAssets,
            by_status: byStatus,
            outbox: outboxSummary,
            recent_events: recentEvents,
        },
    });
}

export async function listEvents(req, res) {
    if (!req.user || !["ADMIN", "ISSUER"].includes(req.user.role)) {
        return res.status(403).json({
            success: false,
            message: "You do not have permission to view audit events",
        });
    }

    const { page, limit, offset } = parsePagination(req.query ?? {});
    const where = {};

    const rawEventType =
        typeof req.query?.eventType === "string"
            ? req.query.eventType.trim()
            : "";
    if (rawEventType && rawEventType !== "all") {
        if (rawEventType.length > 80) {
            return res.status(400).json({
                success: false,
                message: "Invalid eventType filter",
            });
        }
        where.event_type = rawEventType;
    }

    const rawAssetId =
        typeof req.query?.assetId === "string" ? req.query.assetId.trim() : "";
    if (rawAssetId) {
        if (!UUID_REGEX.test(rawAssetId)) {
            return res.status(400).json({
                success: false,
                message: "assetId filter must be a valid UUID",
            });
        }
        where.asset_id = rawAssetId.toLowerCase();
    }

    if (req.user.role !== "ADMIN") {
        const ownedAssets = await Asset.findAll({
            where: { issued_by: req.user.id },
            attributes: ["id"],
            raw: true,
        });
        const ownedIds = ownedAssets.map((a) => a.id);

        if (ownedIds.length === 0) {
            return res.status(200).json({
                success: true,
                data: {
                    items: [],
                    pagination: { page, limit, total: 0, totalPages: 1 },
                },
            });
        }

        if (where.asset_id) {
            if (!ownedIds.includes(where.asset_id)) {
                return res.status(403).json({
                    success: false,
                    message: "You do not have permission to view events for this asset",
                });
            }
        } else {
            where.asset_id = { [Op.in]: ownedIds };
        }
    }

    const result = await AssetEvent.findAndCountAll({
        where,
        attributes: [
            "id",
            "asset_id",
            "event_type",
            "performed_by",
            "metadata",
            "created_at",
        ],
        order: [["created_at", "DESC"]],
        limit,
        offset,
    });

    const items = await attachAssetSummaries(result.rows);
    const total = Number(result.count) || 0;

    return res.status(200).json({
        success: true,
        data: {
            items,
            pagination: {
                page,
                limit,
                total,
                totalPages: Math.max(1, Math.ceil(total / limit)),
            },
        },
    });
}
