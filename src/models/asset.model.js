
import { DataTypes } from "sequelize";
import sequelize from "../config/db.js";

const Asset = sequelize.define("Asset", {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
    },
    title: {
        type: DataTypes.TEXT,
        allowNull: false,
    },
    description: DataTypes.TEXT,
    owner_name: DataTypes.TEXT,
    document_hash: {
        type: DataTypes.TEXT,
        allowNull: false,
        unique: true,
    },
    ipfs_url: {
        type: DataTypes.TEXT,
        allowNull: false,
    },
    metadata_uri: DataTypes.TEXT,
    status: {
        type: DataTypes.TEXT,
        defaultValue: "pending_mint",
        validate: {
            isIn: [[
                "pending_mint",
                "active",
                "expired",
                "revoked",
                "mint_failed",
                "fraud_detected",
                "suspended",
            ]],
        },
    },
    issued_by: {
        type: DataTypes.UUID,
        allowNull: false,
    },
    issued_at: DataTypes.DATE,
    expiry_date: DataTypes.DATE,
    similarity_score: DataTypes.FLOAT,
    token_id: DataTypes.TEXT,
    tx_hash: DataTypes.TEXT,
    is_duplicate: {
        type: DataTypes.BOOLEAN,
        defaultValue: false,
    },
    verification_url: DataTypes.TEXT,
    created_at: {
        type: DataTypes.DATE,
        defaultValue: DataTypes.NOW,
    },

    idempotency_key: DataTypes.TEXT,
    mint_attempts: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0,
    },
    mint_started_at: DataTypes.DATE,
    mint_confirmed_at: DataTypes.DATE,
    mint_error: DataTypes.TEXT,
}, {
    tableName: "assets",
    timestamps: false,
});

export default Asset;
