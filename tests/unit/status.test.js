import test from "node:test";
import assert from "node:assert/strict";
import {
    allowedStatuses,
    allowedTransitions
} from "../../src/utils/status.js";

test("should contain supported asset statuses", () => {
    for (const status of [
        "pending_mint",
        "active",
        "revoked",
        "expired",
        "mint_failed"
    ]) {
        assert.ok(allowedStatuses.includes(status));
    }
});

test("pending_mint should transition to active", () => {
    assert.ok(allowedTransitions.pending_mint.includes("active"));
});

test("active should transition to revoked", () => {
    assert.ok(allowedTransitions.active.includes("revoked"));
});

test("revoked should not transition to active", () => {
    assert.ok(!allowedTransitions.revoked.includes("active"));
});

test("fraud_detected should not transition to active", () => {
    assert.ok(!allowedTransitions.fraud_detected.includes("active"));
});

test("mint_failed should transition to pending_mint", () => {
    assert.ok(allowedTransitions.mint_failed.includes("pending_mint"));
});

test("all configured transitions should use valid statuses", () => {
    for (const [currentStatus, nextStatuses] of Object.entries(allowedTransitions)) {
        assert.ok(allowedStatuses.includes(currentStatus));

        for (const nextStatus of nextStatuses) {
            assert.ok(allowedStatuses.includes(nextStatus));
        }
    }
});