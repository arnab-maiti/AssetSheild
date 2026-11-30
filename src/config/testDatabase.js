import "dotenv/config";
import { Sequelize } from "sequelize";

if (process.env.NODE_ENV !== "test") {
    throw new Error("Test database can only be used in test environment");
}

if (!process.env.TEST_DB_URL) {
    throw new Error("TEST_DB_URL is required for integration tests");
}

if (!process.env.TEST_DB_URL.includes("AssetShield_test")) {
    throw new Error("Refusing to connect: TEST_DB_URL must target AssetShield_test");
}

const testSequelize = new Sequelize(process.env.TEST_DB_URL, {
    logging: false,
    pool: {
        max: 2,
        min: 0,
        acquire: 10000,
        idle: 1000,
    },
});

export default testSequelize;