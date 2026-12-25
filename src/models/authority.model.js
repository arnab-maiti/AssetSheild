import { DataTypes } from "sequelize";
import sequelize from "../config/db.js";

const Authority = sequelize.define(
    "Authority",
    {
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true,
        },
        name: {
            type: DataTypes.TEXT,
            allowNull: false,
        },
        wallet_address: {
            type: DataTypes.TEXT,
            unique: true,
            allowNull: true,
        },
        role: {
            type: DataTypes.TEXT,
            defaultValue: "ISSUER",
            allowNull: false,
        },
        email: {
            type: DataTypes.TEXT,
            allowNull: true,
        },
        password_hash: {
            type: DataTypes.TEXT,
            allowNull: true,
        },
        is_active: {
            type: DataTypes.BOOLEAN,
            defaultValue: false,
            allowNull: false,
        },
        google_sub: {
            type: DataTypes.TEXT,
            allowNull: true,
        },
        auth_provider: {
            type: DataTypes.TEXT,
            defaultValue: "local",
            allowNull: false,
            validate: {
                isIn: [["local", "google"]],
            },
        },
        created_at: {
            type: DataTypes.DATE,
            defaultValue: DataTypes.NOW,
        },
    },
    {
        tableName: "authorities",
        timestamps: false,
    }
);

export default Authority;