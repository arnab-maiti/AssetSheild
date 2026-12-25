import { DataTypes } from "sequelize";
import sequelize from "../config/db.js";

const BlockchainOutbox = sequelize.define(
    "BlockchainOutbox",
    {
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true,
        },
        asset_id: {
            type: DataTypes.UUID,
            allowNull: false,
        },
        event_type: {
            type: DataTypes.TEXT,
            allowNull: false,
            validate: {
                isIn: [["ASSET_REVOCATION_REQUESTED"]],
            },
        },
        dedupe_key: {
            type: DataTypes.TEXT,
            allowNull: false,
            unique: true,
        },
        payload: {
            type: DataTypes.JSONB,
            allowNull: false,
        },
        status: {
            type: DataTypes.TEXT,
            allowNull: false,
            defaultValue: "pending",
            validate: {
                isIn: [["pending", "processing", "completed", "failed"]],
            },
        },
        attempts: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 0,
            validate: {
                min: 0,
            },
        },
        available_at: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW,
        },
        locked_at: {
            type: DataTypes.DATE,
            allowNull: true,
        },
        locked_by: {
            type: DataTypes.TEXT,
            allowNull: true,
        },
        last_error: {
            type: DataTypes.TEXT,
            allowNull: true,
        },
        created_at: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW,
        },
        updated_at: {
            type: DataTypes.DATE,
            allowNull: false,
            defaultValue: DataTypes.NOW,
        },
        processed_at: {
            type: DataTypes.DATE,
            allowNull: true,
        },
    },
    {
        tableName: "blockchain_outbox",
        timestamps: false,
    }
);

export default BlockchainOutbox;
