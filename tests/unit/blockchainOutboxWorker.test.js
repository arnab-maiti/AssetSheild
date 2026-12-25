import { describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { ethers } from "ethers";

import { BlockchainError, EXPECTED_CHAIN_ID } from "../../src/config/blockchain.js";
import { REVOCATION_OUTBOX_EVENT_TYPE } from "../../src/services/revocation.service.js";
import {
    PERMANENT_ERROR_PREFIX,
    REVOCATION_CONFIRMED_EVENT_TYPE,
    REVOCATION_SUBMITTED_EVENT_TYPE,
    calculateBackoffDelayMs,
    claimOutboxEvents,
    createOutboxWorker,
    loadWorkerConfig,
    processOutboxEvent,
    sanitizeErrorMessage,
    validateOutboxEventPayload,
} from "../../src/workers/blockchainOutbox.worker.js";

const ASSET_CONTRACT = ethers.getAddress(
    "0x1c41ca43a8ba97940590994b00921b0ae787208f"
);
const REGISTRY_ADDRESS = ethers.Wallet.createRandom().address;
const SIGNER_ADDRESS = ethers.Wallet.createRandom().address;
const ACTOR_ID = "11111111-1111-4111-8111-111111111111";
const ASSET_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const EVIDENCE_HASH =
    "0x" + crypto.createHash("sha256").update("worker-evidence-1").digest("hex");
const OTHER_EVIDENCE_HASH =
    "0x" + crypto.createHash("sha256").update("worker-evidence-2").digest("hex");
const TX_HASH = "0x" + "a".repeat(64);
const SECRET_RPC_URL = "https://sepolia.example.invalid/v2/secret-token-xyz";

function makeOutboxRow(overrides = {}) {
    const now = new Date("2026-12-24T12:00:00.000Z");
    return {
        id: crypto.randomUUID(),
        asset_id: ASSET_ID,
        event_type: REVOCATION_OUTBOX_EVENT_TYPE,
        dedupe_key: `${REVOCATION_OUTBOX_EVENT_TYPE}:${ASSET_ID}`,
        payload: {
            assetContract: ASSET_CONTRACT,
            tokenId: "1",
            evidenceHash: EVIDENCE_HASH,
            chainId: "11155111",
        },
        status: "pending",
        attempts: 0,
        available_at: new Date(now.getTime() - 1000),
        locked_at: null,
        locked_by: null,
        last_error: null,
        created_at: new Date(now.getTime() - 2000),
        updated_at: new Date(now.getTime() - 2000),
        processed_at: null,
        ...overrides,
    };
}

function createFakeOutboxDb(initialRows = []) {
    const rows = initialRows.map((row) => ({ ...row }));
    const queries = [];
    let lockChain = Promise.resolve();

    const sequelize = {
        async transaction(cb) {
            let release;
            const prev = lockChain;
            lockChain = new Promise((r) => {
                release = r;
            });
            await prev;
            try {
                return await cb({ id: crypto.randomUUID() });
            } finally {
                release();
            }
        },
        async query(sql, options = {}) {
            queries.push({ sql, replacements: options.replacements });
            const r = options.replacements ?? {};

            if (sql.includes("MAX_ATTEMPTS_EXCEEDED") || sql.includes("attempts >= :maxAttempts")) {
                let count = 0;
                for (const row of rows) {
                    if (
                        row.event_type === r.eventType &&
                        row.status === "processing" &&
                        row.locked_at &&
                        row.locked_at <= r.staleBefore &&
                        row.attempts >= r.maxAttempts
                    ) {
                        row.status = "failed";
                        row.locked_at = null;
                        row.locked_by = null;
                        row.processed_at = r.now;
                        row.updated_at = r.now;
                        row.last_error = r.maxAttemptsError;
                        count += 1;
                    }
                }
                return [null, count];
            }

            if (sql.includes("FOR UPDATE SKIP LOCKED")) {
                const eligible = rows
                    .filter((row) => {
                        if (row.event_type !== r.eventType) return false;
                        if (row.attempts >= r.maxAttempts) return false;
                        if (row.status === "pending" && row.available_at <= r.now) {
                            return true;
                        }
                        if (
                            row.status === "failed" &&
                            row.processed_at === null &&
                            row.available_at <= r.now
                        ) {
                            return true;
                        }
                        if (
                            row.status === "processing" &&
                            row.locked_at &&
                            row.locked_at <= r.staleBefore
                        ) {
                            return true;
                        }
                        return false;
                    })
                    .sort((a, b) => a.available_at - b.available_at || a.created_at - b.created_at)
                    .slice(0, r.batchSize);

                return eligible.map((row) => {
                    row.status = "processing";
                    row.attempts += 1;
                    row.locked_at = r.now;
                    row.locked_by = r.workerId;
                    row.updated_at = r.now;
                    return { ...row };
                });
            }

            if (sql.includes("SET status = 'completed'")) {
                const row = rows.find(
                    (entry) => entry.id === r.id && entry.locked_by === r.workerId
                );
                if (row) {
                    row.status = "completed";
                    row.processed_at = r.now;
                    row.locked_at = null;
                    row.locked_by = null;
                    row.last_error = null;
                    row.updated_at = r.now;
                }
                return [null, row ? 1 : 0];
            }

            if (sql.includes("SET status = 'failed'")) {
                const row = rows.find(
                    (entry) => entry.id === r.id && entry.locked_by === r.workerId
                );
                if (row) {
                    row.status = "failed";
                    row.available_at = r.availableAt;
                    row.processed_at = r.processedAt;
                    row.locked_at = null;
                    row.locked_by = null;
                    row.last_error = r.lastError;
                    row.updated_at = r.now;
                }
                return [null, row ? 1 : 0];
            }

            throw new Error(`Unexpected query in fake DB: ${sql}`);
        },
    };

    return { rows, queries, sequelize };
}

function createFakeAuditStore(initialEvents = []) {
    const events = [...initialEvents];
    const AssetEvent = {
        async findOne({ where }) {
            const matches = events.filter(
                (entry) =>
                    entry.asset_id === where.asset_id &&
                    entry.event_type === where.event_type
            );
            return matches.length > 0 ? matches[matches.length - 1] : null;
        },
        async create(data) {
            const record = {
                id: crypto.randomUUID(),
                ...data,
                created_at: new Date(),
            };
            events.push(record);
            return record;
        },
    };
    const Asset = {
        async findByPk() {
            return { id: ASSET_ID, issued_by: ACTOR_ID };
        },
    };
    return { events, AssetEvent, Asset };
}

function createBaseDeps(db, audit, overrides = {}) {
    const state = {
        revoked: false,
        onChainHash: ethers.ZeroHash,
        revokeCalls: [],
        authorized: true,
        code: "0x60806040",
        receipt: { status: 1, blockNumber: 123456, hash: TX_HASH },
        txWaitBehavior: null,
        existingReceipt: null,
        ...overrides.chainState,
    };

    const logs = [];
    const logger = (level, event, fields) => {
        logs.push({ level, event, fields });
    };

    const provider = {
        getNetwork: async () => ({ chainId: EXPECTED_CHAIN_ID }),
        getCode: async () => state.code,
        getTransactionReceipt: async () => state.existingReceipt,
        ...(overrides.provider ?? {}),
    };

    const signer = {
        getAddress: async () => SIGNER_ADDRESS,
        ...(overrides.signer ?? {}),
    };

    const registryRead = {
        target: REGISTRY_ADDRESS,
        authorizedRevokers: async () => state.authorized,
        isRevoked: async () => state.revoked,
        revocations: async () => ({
            revoked: state.revoked,
            evidenceHash: state.onChainHash,
        }),
        ...(overrides.registryRead ?? {}),
    };

    const registryWrite = {
        target: REGISTRY_ADDRESS,
        revoke: async (assetContract, tokenId, evidenceHash) => {
            state.revokeCalls.push({ assetContract, tokenId, evidenceHash });
            return {
                hash: TX_HASH,
                wait: async () => {
                    if (state.txWaitBehavior) {
                        return state.txWaitBehavior(state);
                    }
                    if (state.receipt?.status === 1) {
                        state.revoked = true;
                        state.onChainHash = evidenceHash;
                    }
                    return state.receipt;
                },
            };
        },
        ...(overrides.registryWrite ?? {}),
    };

    const deps = {
        sequelize: db.sequelize,
        AssetEvent: audit.AssetEvent,
        Asset: audit.Asset,
        getReadProvider: () => provider,
        getSigner: () => signer,
        getRegistryReadContract: () => registryRead,
        getRegistryWriteContract: () => registryWrite,
        validateNetwork: async (p) => {
            const net = await p.getNetwork();
            if (net.chainId !== EXPECTED_CHAIN_ID) {
                throw new BlockchainError(
                    "WRONG_CHAIN_ID",
                    `Wrong chain ID: ${net.chainId}`
                );
            }
            return net;
        },
        now: () => new Date("2026-12-24T12:00:00.000Z"),
        randomFn: () => 0,
        logger,
        ...(overrides.deps ?? {}),
    };

    return { deps, state, logs };
}

function testConfig(overrides = {}) {
    return loadWorkerConfig({
        batchSize: 10,
        pollIntervalMs: 250,
        maxAttempts: 3,
        baseDelayMs: 1000,
        maxDelayMs: 10000,
        leaseTimeoutMs: 60000,
        confirmTimeoutMs: 1000,
        workerId: "worker-test-1",
        ...overrides,
    });
}

describe("Phase 5 - Blockchain Outbox Worker", () => {
    describe("Claiming, concurrency, and lease recovery", () => {
        it("claims pending events with FOR UPDATE SKIP LOCKED and increments attempts", async () => {
            const row = makeOutboxRow();
            const db = createFakeOutboxDb([row]);
            const cfg = testConfig();

            const claimed = await claimOutboxEvents(cfg, {
                sequelize: db.sequelize,
                now: () => new Date("2026-12-24T12:00:00.000Z"),
            });

            assert.equal(claimed.length, 1);
            assert.equal(claimed[0].status, "processing");
            assert.equal(claimed[0].attempts, 1);
            assert.equal(claimed[0].locked_by, "worker-test-1");
            assert.ok(db.queries.some((q) => q.sql.includes("FOR UPDATE SKIP LOCKED")));
        });

        it("prevents two concurrent workers from claiming the same event", async () => {
            const row1 = makeOutboxRow();
            const row2 = makeOutboxRow({
                asset_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
                dedupe_key: `${REVOCATION_OUTBOX_EVENT_TYPE}:bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb`,
            });
            const db = createFakeOutboxDb([row1, row2]);
            const now = () => new Date("2026-12-24T12:00:00.000Z");

            const [w1, w2] = await Promise.all([
                claimOutboxEvents(testConfig({ workerId: "worker-A", batchSize: 1 }), {
                    sequelize: db.sequelize,
                    now,
                }),
                claimOutboxEvents(testConfig({ workerId: "worker-B", batchSize: 1 }), {
                    sequelize: db.sequelize,
                    now,
                }),
            ]);

            assert.equal(w1.length, 1);
            assert.equal(w2.length, 1);
            assert.notEqual(w1[0].id, w2[0].id);
        });

        it("recovers stale processing leases below maxAttempts and retires exhausted ones", async () => {
            const now = new Date("2026-12-24T12:00:00.000Z");
            const staleTime = new Date(now.getTime() - 120000);
            const recoverable = makeOutboxRow({
                status: "processing",
                attempts: 1,
                locked_at: staleTime,
                locked_by: "dead-worker",
            });
            const exhausted = makeOutboxRow({
                asset_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
                dedupe_key: `${REVOCATION_OUTBOX_EVENT_TYPE}:cccccccc-cccc-4ccc-8ccc-cccccccccccc`,
                status: "processing",
                attempts: 3,
                locked_at: staleTime,
                locked_by: "dead-worker",
            });
            const db = createFakeOutboxDb([recoverable, exhausted]);

            const claimed = await claimOutboxEvents(testConfig({ maxAttempts: 3 }), {
                sequelize: db.sequelize,
                now: () => now,
            });

            assert.equal(claimed.length, 1);
            assert.equal(claimed[0].id, recoverable.id);
            assert.equal(claimed[0].attempts, 2);

            const retiredRow = db.rows.find((r) => r.id === exhausted.id);
            assert.equal(retiredRow.status, "failed");
            assert.equal(retiredRow.locked_at, null);
            assert.ok(retiredRow.processed_at instanceof Date);
            assert.ok(retiredRow.last_error.startsWith(PERMANENT_ERROR_PREFIX));
        });
    });

    describe("Payload and blockchain configuration validation", () => {
        it("rejects invalid event type, bad contract address, bad tokenId, zero hash, and wrong chainId", () => {
            assert.throws(
                () => validateOutboxEventPayload(makeOutboxRow({ event_type: "OTHER" })),
                (err) => err.code === "INVALID_EVENT_TYPE" && err.permanent
            );
            assert.throws(
                () =>
                    validateOutboxEventPayload(
                        makeOutboxRow({
                            payload: {
                                assetContract: "bad-address",
                                tokenId: "1",
                                evidenceHash: EVIDENCE_HASH,
                                chainId: "11155111",
                            },
                        })
                    ),
                (err) => err.code === "INVALID_PAYLOAD" && err.permanent
            );
            assert.throws(
                () =>
                    validateOutboxEventPayload(
                        makeOutboxRow({
                            payload: {
                                assetContract: ASSET_CONTRACT,
                                tokenId: "0",
                                evidenceHash: EVIDENCE_HASH,
                                chainId: "11155111",
                            },
                        })
                    ),
                (err) => err.code === "INVALID_PAYLOAD" && err.permanent
            );
            assert.throws(
                () =>
                    validateOutboxEventPayload(
                        makeOutboxRow({
                            payload: {
                                assetContract: ASSET_CONTRACT,
                                tokenId: "1",
                                evidenceHash: "0x" + "0".repeat(64),
                                chainId: "11155111",
                            },
                        })
                    ),
                (err) => err.code === "INVALID_PAYLOAD" && err.permanent
            );
            assert.throws(
                () =>
                    validateOutboxEventPayload(
                        makeOutboxRow({
                            payload: {
                                assetContract: ASSET_CONTRACT,
                                tokenId: "1",
                                evidenceHash: EVIDENCE_HASH,
                                chainId: "1",
                            },
                        })
                    ),
                (err) => err.code === "WRONG_CHAIN_ID" && err.permanent
            );
        });

        it("marks event permanently failed when registry address is missing", async () => {
            const db = createFakeOutboxDb([makeOutboxRow()]);
            const audit = createFakeAuditStore();
            const cfg = testConfig();
            const [claimed] = await claimOutboxEvents(cfg, {
                sequelize: db.sequelize,
                now: () => new Date("2026-12-24T12:00:00.000Z"),
            });
            const { deps, state } = createBaseDeps(db, audit, {
                deps: {
                    getRegistryReadContract: () => {
                        throw new BlockchainError(
                            "MISSING_REGISTRY_ADDRESS",
                            "REVOCATION_REGISTRY_ADDRESS is required"
                        );
                    },
                },
            });

            const result = await processOutboxEvent(claimed, cfg, deps);
            assert.equal(result.outcome, "failed");
            assert.equal(result.permanent, true);
            assert.equal(result.code, "MISSING_REGISTRY_ADDRESS");
            assert.equal(state.revokeCalls.length, 0);
            assert.ok(db.rows[0].processed_at instanceof Date);
            assert.ok(db.rows[0].last_error.startsWith(PERMANENT_ERROR_PREFIX));
        });

        it("marks event permanently failed when signer is not an authorized revoker", async () => {
            const db = createFakeOutboxDb([makeOutboxRow()]);
            const audit = createFakeAuditStore();
            const cfg = testConfig();
            const [claimed] = await claimOutboxEvents(cfg, {
                sequelize: db.sequelize,
                now: () => new Date("2026-12-24T12:00:00.000Z"),
            });
            const { deps, state } = createBaseDeps(db, audit, {
                chainState: { authorized: false },
            });

            const result = await processOutboxEvent(claimed, cfg, deps);
            assert.equal(result.outcome, "failed");
            assert.equal(result.permanent, true);
            assert.equal(result.code, "UNAUTHORIZED_SIGNER");
            assert.equal(state.revokeCalls.length, 0);
        });
    });

    describe("Blockchain execution, reconciliation, and retries", () => {
        it("submits revoke, verifies on-chain state, records audits, and marks completed", async () => {
            const db = createFakeOutboxDb([makeOutboxRow()]);
            const audit = createFakeAuditStore();
            const cfg = testConfig();
            const [claimed] = await claimOutboxEvents(cfg, {
                sequelize: db.sequelize,
                now: () => new Date("2026-12-24T12:00:00.000Z"),
            });
            const { deps, state } = createBaseDeps(db, audit);

            const result = await processOutboxEvent(claimed, cfg, deps);
            assert.equal(result.outcome, "completed");
            assert.equal(result.reconciled, false);
            assert.equal(result.txHash, TX_HASH);
            assert.equal(result.blockNumber, 123456);
            assert.equal(state.revokeCalls.length, 1);

            const stored = db.rows[0];
            assert.equal(stored.status, "completed");
            assert.equal(stored.locked_at, null);
            assert.equal(stored.locked_by, null);
            assert.equal(stored.last_error, null);
            assert.ok(stored.processed_at instanceof Date);

            assert.ok(
                audit.events.some((e) => e.event_type === REVOCATION_SUBMITTED_EVENT_TYPE)
            );
            const confirmed = audit.events.find(
                (e) => e.event_type === REVOCATION_CONFIRMED_EVENT_TYPE
            );
            assert.ok(confirmed);
            assert.equal(confirmed.metadata.transaction_hash, TX_HASH);
            assert.equal(confirmed.metadata.block_number, 123456);
        });

        it("reconciles already revoked asset with matching hash without sending a tx", async () => {
            const db = createFakeOutboxDb([makeOutboxRow()]);
            const audit = createFakeAuditStore();
            const cfg = testConfig();
            const [claimed] = await claimOutboxEvents(cfg, {
                sequelize: db.sequelize,
                now: () => new Date("2026-12-24T12:00:00.000Z"),
            });
            const { deps, state } = createBaseDeps(db, audit, {
                chainState: { revoked: true, onChainHash: EVIDENCE_HASH },
            });

            const result = await processOutboxEvent(claimed, cfg, deps);
            assert.equal(result.outcome, "completed");
            assert.equal(result.reconciled, true);
            assert.equal(state.revokeCalls.length, 0);
            assert.equal(db.rows[0].status, "completed");
        });

        it("marks permanent conflict when already revoked with a different evidence hash", async () => {
            const db = createFakeOutboxDb([makeOutboxRow()]);
            const audit = createFakeAuditStore();
            const cfg = testConfig();
            const [claimed] = await claimOutboxEvents(cfg, {
                sequelize: db.sequelize,
                now: () => new Date("2026-12-24T12:00:00.000Z"),
            });
            const { deps, state } = createBaseDeps(db, audit, {
                chainState: { revoked: true, onChainHash: OTHER_EVIDENCE_HASH },
            });

            const result = await processOutboxEvent(claimed, cfg, deps);
            assert.equal(result.outcome, "failed");
            assert.equal(result.permanent, true);
            assert.equal(result.code, "EVIDENCE_HASH_CONFLICT");
            assert.equal(state.revokeCalls.length, 0);
            assert.ok(db.rows[0].processed_at instanceof Date);
        });

        it("marks permanent failure on reverted transaction receipt", async () => {
            const db = createFakeOutboxDb([makeOutboxRow()]);
            const audit = createFakeAuditStore();
            const cfg = testConfig();
            const [claimed] = await claimOutboxEvents(cfg, {
                sequelize: db.sequelize,
                now: () => new Date("2026-12-24T12:00:00.000Z"),
            });
            const { deps } = createBaseDeps(db, audit, {
                chainState: { receipt: { status: 0, blockNumber: 123456 } },
            });

            const result = await processOutboxEvent(claimed, cfg, deps);
            assert.equal(result.outcome, "failed");
            assert.equal(result.permanent, true);
            assert.equal(result.code, "TX_REVERTED");
        });

        it("handles confirmation timeout with retry backoff and avoids duplicate tx on retry", async () => {
            const db = createFakeOutboxDb([makeOutboxRow()]);
            const audit = createFakeAuditStore();
            const cfg = testConfig({
                confirmTimeoutMs: 1000,
                baseDelayMs: 2000,
                maxAttempts: 3,
            });
            const [attempt1] = await claimOutboxEvents(cfg, {
                sequelize: db.sequelize,
                now: () => new Date("2026-12-24T12:00:00.000Z"),
            });

            const { deps: deps1, state: state1 } = createBaseDeps(db, audit, {
                chainState: {
                    txWaitBehavior: async () => {
                        await new Promise((r) => setTimeout(r, 1500));
                        return { status: 1, blockNumber: 1 };
                    },
                },
            });

            const firstResult = await processOutboxEvent(attempt1, cfg, deps1);
            assert.equal(firstResult.outcome, "failed");
            assert.equal(firstResult.permanent, false);
            assert.equal(firstResult.code, "TX_TIMEOUT");
            assert.equal(state1.revokeCalls.length, 1);
            assert.equal(db.rows[0].processed_at, null);
            assert.equal(
                db.rows[0].available_at.toISOString(),
                "2026-12-24T12:00:02.000Z"
            );

            // Retry after backoff: previous tx exists and is still pending -> do NOT resend!
            const [attempt2] = await claimOutboxEvents(cfg, {
                sequelize: db.sequelize,
                now: () => new Date("2026-12-24T12:00:03.000Z"),
            });
            const { deps: deps2, state: state2 } = createBaseDeps(db, audit, {
                chainState: { existingReceipt: null },
            });
            const secondResult = await processOutboxEvent(attempt2, cfg, deps2);
            assert.equal(secondResult.outcome, "failed");
            assert.equal(secondResult.code, "TX_CONFIRMATION_PENDING");
            assert.equal(state2.revokeCalls.length, 0);
        });

        it("stops retrying after maxAttempts on transient RPC failures and sanitizes secrets", async () => {
            const db = createFakeOutboxDb([makeOutboxRow({ attempts: 2 })]);
            const audit = createFakeAuditStore();
            const cfg = testConfig({ maxAttempts: 3 });
            const [claimed] = await claimOutboxEvents(cfg, {
                sequelize: db.sequelize,
                now: () => new Date("2026-12-24T12:00:00.000Z"),
            });
            const { deps } = createBaseDeps(db, audit, {
                deps: {
                    validateNetwork: async () => {
                        throw new Error(`Connection failed to ${SECRET_RPC_URL}`);
                    },
                },
            });

            const result = await processOutboxEvent(claimed, cfg, deps);
            assert.equal(result.outcome, "failed");
            assert.equal(result.permanent, true);
            assert.equal(result.exhausted, true);
            assert.ok(db.rows[0].processed_at instanceof Date);
            assert.ok(!db.rows[0].last_error.includes(SECRET_RPC_URL));
            assert.ok(db.rows[0].last_error.includes("[REDACTED_URL]"));
        });

        it("calculates bounded exponential backoff with jitter", () => {
            assert.equal(
                calculateBackoffDelayMs(1, { baseDelayMs: 1000, maxDelayMs: 10000, randomFn: () => 0 }),
                1000
            );
            assert.equal(
                calculateBackoffDelayMs(2, { baseDelayMs: 1000, maxDelayMs: 10000, randomFn: () => 0 }),
                2000
            );
            assert.equal(
                calculateBackoffDelayMs(3, { baseDelayMs: 1000, maxDelayMs: 10000, randomFn: () => 1 }),
                5000
            );
            assert.equal(
                calculateBackoffDelayMs(10, { baseDelayMs: 1000, maxDelayMs: 10000, randomFn: () => 1 }),
                10000
            );
            assert.ok(!sanitizeErrorMessage(`bad ${SECRET_RPC_URL}`).includes(SECRET_RPC_URL));
        });
    });

    describe("Worker lifecycle and shutdown", () => {
        it("prevents overlapping polling runs and shuts down gracefully", async () => {
            const db = createFakeOutboxDb([makeOutboxRow()]);
            const audit = createFakeAuditStore();
            let releaseHold;
            const hold = new Promise((r) => {
                releaseHold = r;
            });

            const { deps } = createBaseDeps(db, audit, {
                deps: {
                    validateNetwork: async () => {
                        await hold;
                        return { chainId: EXPECTED_CHAIN_ID };
                    },
                },
            });

            const worker = createOutboxWorker({
                config: testConfig({ pollIntervalMs: 5000 }),
                deps,
            });

            const firstRun = worker.runOnce();
            const overlappingRun = await worker.runOnce();
            assert.equal(overlappingRun.skipped, true);

            const stopPromise = worker.stop();
            releaseHold();

            const [firstResult] = await Promise.all([firstRun, stopPromise]);
            assert.equal(firstResult.skipped, false);
            assert.equal(firstResult.completed, 1);
            assert.equal(worker.getState().running, false);
            assert.equal(worker.getState().inFlight, false);
        });
    });
});
