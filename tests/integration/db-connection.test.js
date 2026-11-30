import test from "node:test";
import assert from "node:assert/strict";
import testSequelize from "../../src/config/testDatabase.js";

test("should connect only to AssetShield_test database", async () => {
    try {
        const [results] = await testSequelize.query(
            "SELECT current_database() AS database_name"
        );

        assert.equal(results[0].database_name, "AssetShield_test");
    } finally {
        await testSequelize.close();
    }
});