import { describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { ethers } from "ethers";
import { UniqueConstraintError } from "sequelize";

import app from "../../src/app.js";
import { requireRole } from "../../src/middleware/auth.middleware.js";
import { updateAssetStatusService } from "../../src/services/updateStatus.service.js";
import {
    REVOCATION_AUDIT_EVENT_TYPE,
    REVOCATION_OUTBOX_EVENT_TYPE,
    RevocationError,
    buildRevocationDedupeKey,
    normalizeEvidenceHash,
    revokeAssetService,
} from "../../src/services/revocation.service.js";

const VALID_ASSET_CONTRACT = "0x1c41ca43a8ba97940590994b00921b0ae787208f";
const CHECKSUM_ASSET_CONTRACT = ethers.getAddress(VALID_ASSET_CONTRACT);
const VALID_EVIDENCE_HASH =
    "0x" + crypto.createHash("sha256").update("evidence-doc-1").digest("hex");
const ADMIN_USER = {
    id: "11111111-1111-4111-8111-111111111111",
    role: "ADMIN",
};
const ISSUER_USER = {
    id: "22222222-2222-4222-8222-222222222222",
    role: "ISSUER",
};
const ASSET_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function createInMemoryEnv(initialAsset = null, overrides = {}) {
    const store = {
        assets: new Map(),
        events: [],
        outbox: [],
    };

    if (initialAsset) {
        store.assets.set(initialAsset.id, { ...initialAsset });
    }

    let lockChain = Promise.resolve();
    const txCalls = {
        started: 0,
        committed: 0,
        rolledBack: 0,
        lockUsed: null,
    };

    const makeAssetInstance = (row) => ({
        ...row,
        async save({ transaction }) {
            if (!transaction) {
                throw new Error("Expected transaction on asset.save()");
            }
            transaction._stage.assets.set(this.id, {
                ...row,
                ...this,
                save: undefined,
            });
            return this;
        },
    });

    const sequelizeMock = {
        async transaction(callback) {
            txCalls.started += 1;

            let releaseLock;
            const prev = lockChain;
            lockChain = new Promise((resolve) => {
                releaseLock = resolve;
            });
            await prev;

            const tx = {
                LOCK: { UPDATE: "UPDATE" },
                _stage: {
                    assets: new Map(store.assets),
                    events: [...store.events],
                    outbox: [...store.outbox],
                },
            };

            try {
                const result = await callback(tx);
                store.assets = tx._stage.assets;
                store.events = tx._stage.events;
                store.outbox = tx._stage.outbox;
                txCalls.committed += 1;
                return result;
            } catch (error) {
                txCalls.rolledBack += 1;
                throw error;
            } finally {
                releaseLock();
            }
        },
    };

    const AssetModel = {
        async findByPk(id, options = {}) {
            txCalls.lockUsed = options.lock ?? null;
            const source = options.transaction?._stage?.assets ?? store.assets;
            const found = source.get(id);
            return found ? makeAssetInstance(found) : null;
        },
    };

    const createAssetEventMock = async (data, transaction) => {
        if (!transaction) {
            throw new Error("Expected transaction on createAssetEvent()");
        }
        if (overrides.eventError) {
            throw overrides.eventError;
        }
        const record = {
            id: crypto.randomUUID(),
            ...data,
            created_at: new Date(),
        };
        transaction._stage.events.push(record);
        return record;
    };

    const OutboxModel = {
        async create(data, options = {}) {
            if (!options.transaction) {
                throw new Error("Expected transaction on Outbox.create()");
            }
            if (overrides.outboxError) {
                throw overrides.outboxError;
            }
            const exists = options.transaction._stage.outbox.some(
                (entry) =>
                    entry.dedupe_key === data.dedupe_key ||
                    (entry.asset_id === data.asset_id &&
                        entry.event_type === REVOCATION_OUTBOX_EVENT_TYPE)
            );
            if (exists) {
                throw new UniqueConstraintError({
                    message: "duplicate key value violates unique constraint",
                });
            }
            const record = {
                id: crypto.randomUUID(),
                ...data,
                created_at: new Date(),
                updated_at: new Date(),
            };
            options.transaction._stage.outbox.push(record);
            return record;
        },
    };

    const deps = {
        sequelize: sequelizeMock,
        Asset: AssetModel,
        BlockchainOutbox: OutboxModel,
        createAssetEvent: createAssetEventMock,
        blockchainConfig: {
            assetContract: VALID_ASSET_CONTRACT,
            chainId: 11155111n,
            ...overrides.blockchainConfig,
        },
    };

    return { store, txCalls, deps };
}

function makeActiveAsset(overrides = {}) {
    return {
        id: ASSET_ID,
        status: "active",
        token_id: "7",
        document_hash: "a".repeat(64),
        title: "Test Certificate",
        ...overrides,
    };
}

describe("Phase 4 - Transactional Revocation Service", () => {
    describe("Success workflow", () => {
        it("revokes an active asset, writes audit event and one outbox event atomically", async () => {
            const { store, txCalls, deps } = createInMemoryEnv(makeActiveAsset());

            const result = await revokeAssetService(
                ASSET_ID,
                VALID_EVIDENCE_HASH.toUpperCase().replace("0X", "0x"),
                ADMIN_USER,
                deps
            );

            assert.equal(txCalls.started, 1);
            assert.equal(txCalls.committed, 1);
            assert.equal(txCalls.rolledBack, 0);
            assert.equal(txCalls.lockUsed, "UPDATE");

            const savedAsset = store.assets.get(ASSET_ID);
            assert.equal(savedAsset.status, "revoked");
            assert.equal(result.asset.status, "revoked");

            assert.equal(store.events.length, 1);
            assert.equal(store.events[0].asset_id, ASSET_ID);
            assert.equal(store.events[0].event_type, REVOCATION_AUDIT_EVENT_TYPE);
            assert.equal(store.events[0].performed_by, ADMIN_USER.id);
            assert.equal(
                store.events[0].metadata.evidence_hash,
                VALID_EVIDENCE_HASH.toLowerCase()
            );
            assert.equal(store.events[0].metadata.old_status, "active");
            assert.equal(store.events[0].metadata.new_status, "revoked");

            assert.equal(store.outbox.length, 1);
            const outbox = store.outbox[0];
            assert.equal(outbox.asset_id, ASSET_ID);
            assert.equal(outbox.event_type, REVOCATION_OUTBOX_EVENT_TYPE);
            assert.equal(outbox.status, "pending");
            assert.equal(outbox.attempts, 0);
            assert.equal(outbox.dedupe_key, buildRevocationDedupeKey(ASSET_ID));
            assert.deepEqual(outbox.payload, {
                assetContract: CHECKSUM_ASSET_CONTRACT,
                tokenId: "7",
                evidenceHash: VALID_EVIDENCE_HASH.toLowerCase(),
                chainId: "11155111",
            });
        });
    });

    describe("Input and blockchain metadata validation", () => {
        it("rejects invalid asset ID without starting a transaction", async () => {
            const { txCalls, deps } = createInMemoryEnv(makeActiveAsset());

            await assert.rejects(
                () => revokeAssetService("not-a-uuid", VALID_EVIDENCE_HASH, ADMIN_USER, deps),
                (error) =>
                    error instanceof RevocationError &&
                    error.code === "INVALID_ASSET_ID" &&
                    error.statusCode === 400
            );
            assert.equal(txCalls.started, 0);
        });

        it("rejects missing asset with 404", async () => {
            const { deps } = createInMemoryEnv(null);

            await assert.rejects(
                () => revokeAssetService(ASSET_ID, VALID_EVIDENCE_HASH, ADMIN_USER, deps),
                (error) =>
                    error instanceof RevocationError &&
                    error.code === "ASSET_NOT_FOUND" &&
                    error.statusCode === 404
            );
        });

        it("rejects missing, malformed, unprefixed, and zero evidence hashes", () => {
            assert.throws(
                () => normalizeEvidenceHash(undefined),
                (err) => err.code === "MISSING_EVIDENCE_HASH"
            );
            assert.throws(
                () => normalizeEvidenceHash("   "),
                (err) => err.code === "MISSING_EVIDENCE_HASH"
            );
            assert.throws(
                () => normalizeEvidenceHash("a".repeat(64)),
                (err) => err.code === "INVALID_EVIDENCE_HASH"
            );
            assert.throws(
                () => normalizeEvidenceHash("0x1234"),
                (err) => err.code === "INVALID_EVIDENCE_HASH"
            );
            assert.throws(
                () => normalizeEvidenceHash("0x" + "g".repeat(64)),
                (err) => err.code === "INVALID_EVIDENCE_HASH"
            );
            assert.throws(
                () => normalizeEvidenceHash("0x" + "0".repeat(64)),
                (err) => err.code === "ZERO_EVIDENCE_HASH"
            );
        });

        it("rejects missing or invalid contract address and chain ID", async () => {
            const missingAddrEnv = createInMemoryEnv(makeActiveAsset(), {
                blockchainConfig: { assetContract: "" },
            });
            await assert.rejects(
                () =>
                    revokeAssetService(
                        ASSET_ID,
                        VALID_EVIDENCE_HASH,
                        ADMIN_USER,
                        missingAddrEnv.deps
                    ),
                (err) => err.code === "MISSING_ASSET_CONTRACT_ADDRESS"
            );

            const invalidAddrEnv = createInMemoryEnv(makeActiveAsset(), {
                blockchainConfig: { assetContract: "invalid-address" },
            });
            await assert.rejects(
                () =>
                    revokeAssetService(
                        ASSET_ID,
                        VALID_EVIDENCE_HASH,
                        ADMIN_USER,
                        invalidAddrEnv.deps
                    ),
                (err) => err.code === "INVALID_CONTRACT_ADDRESS"
            );

            const badChainEnv = createInMemoryEnv(makeActiveAsset(), {
                blockchainConfig: { chainId: 1n },
            });
            await assert.rejects(
                () =>
                    revokeAssetService(
                        ASSET_ID,
                        VALID_EVIDENCE_HASH,
                        ADMIN_USER,
                        badChainEnv.deps
                    ),
                (err) => err.code === "INVALID_CHAIN_ID"
            );
        });

        it("rejects missing or invalid token_id and rolls back", async () => {
            const { store, txCalls, deps } = createInMemoryEnv(
                makeActiveAsset({ token_id: null })
            );

            await assert.rejects(
                () => revokeAssetService(ASSET_ID, VALID_EVIDENCE_HASH, ADMIN_USER, deps),
                (err) => err.code === "MISSING_TOKEN_ID" && err.statusCode === 409
            );

            assert.equal(txCalls.rolledBack, 1);
            assert.equal(store.assets.get(ASSET_ID).status, "active");
            assert.equal(store.outbox.length, 0);
        });
    });

    describe("Business rules for asset statuses", () => {
        const ineligibleCases = [
            { status: "revoked", expectedCode: "ALREADY_REVOKED" },
            { status: "pending_mint", expectedCode: "INVALID_STATUS_FOR_REVOCATION" },
            { status: "mint_failed", expectedCode: "INVALID_STATUS_FOR_REVOCATION" },
            { status: "expired", expectedCode: "INVALID_STATUS_FOR_REVOCATION" },
            { status: "suspended", expectedCode: "INVALID_STATUS_FOR_REVOCATION" },
            { status: "fraud_detected", expectedCode: "FRAUD_APPROVAL_REQUIRED" },
        ];

        for (const testCase of ineligibleCases) {
            it(`rejects ${testCase.status} asset`, async () => {
                const { store, deps } = createInMemoryEnv(
                    makeActiveAsset({ status: testCase.status })
                );

                await assert.rejects(
                    () =>
                        revokeAssetService(
                            ASSET_ID,
                            VALID_EVIDENCE_HASH,
                            ADMIN_USER,
                            deps
                        ),
                    (error) =>
                        error instanceof RevocationError &&
                        error.code === testCase.expectedCode &&
                        error.statusCode === 409
                );

                assert.equal(store.assets.get(ASSET_ID).status, testCase.status);
                assert.equal(store.events.length, 0);
                assert.equal(store.outbox.length, 0);
            });
        }
    });

    describe("Transaction atomicity and concurrency", () => {
        it("rolls back asset status and event when outbox insertion fails", async () => {
            const { store, txCalls, deps } = createInMemoryEnv(makeActiveAsset(), {
                outboxError: new Error("Simulated outbox write failure"),
            });

            await assert.rejects(
                () => revokeAssetService(ASSET_ID, VALID_EVIDENCE_HASH, ADMIN_USER, deps),
                /Simulated outbox write failure/
            );

            assert.equal(txCalls.rolledBack, 1);
            assert.equal(store.assets.get(ASSET_ID).status, "active");
            assert.equal(store.events.length, 0);
            assert.equal(store.outbox.length, 0);
        });

        it("rolls back asset status and leaves no outbox event when audit event insertion fails", async () => {
            const { store, txCalls, deps } = createInMemoryEnv(makeActiveAsset(), {
                eventError: new Error("Simulated event write failure"),
            });

            await assert.rejects(
                () => revokeAssetService(ASSET_ID, VALID_EVIDENCE_HASH, ADMIN_USER, deps),
                /Simulated event write failure/
            );

            assert.equal(txCalls.rolledBack, 1);
            assert.equal(store.assets.get(ASSET_ID).status, "active");
            assert.equal(store.events.length, 0);
            assert.equal(store.outbox.length, 0);
        });

        it("serializes concurrent revocations and inserts only one outbox event", async () => {
            const { store, deps } = createInMemoryEnv(makeActiveAsset());

            const outcomes = await Promise.allSettled([
                revokeAssetService(ASSET_ID, VALID_EVIDENCE_HASH, ADMIN_USER, deps),
                revokeAssetService(ASSET_ID, VALID_EVIDENCE_HASH, ADMIN_USER, deps),
            ]);

            const fulfilled = outcomes.filter((o) => o.status === "fulfilled");
            const rejected = outcomes.filter((o) => o.status === "rejected");

            assert.equal(fulfilled.length, 1);
            assert.equal(rejected.length, 1);
            assert.equal(rejected[0].reason.code, "ALREADY_REVOKED");
            assert.equal(store.events.length, 1);
            assert.equal(store.outbox.length, 1);
        });

        it("maps unique constraint conflicts to DUPLICATE_REVOCATION_EVENT and rolls back", async () => {
            const { store, txCalls, deps } = createInMemoryEnv(makeActiveAsset(), {
                outboxError: new UniqueConstraintError({
                    message: "duplicate key value violates unique constraint",
                }),
            });

            await assert.rejects(
                () => revokeAssetService(ASSET_ID, VALID_EVIDENCE_HASH, ADMIN_USER, deps),
                (error) =>
                    error instanceof RevocationError &&
                    error.code === "DUPLICATE_REVOCATION_EVENT" &&
                    error.statusCode === 409
            );

            assert.equal(txCalls.rolledBack, 1);
            assert.equal(store.assets.get(ASSET_ID).status, "active");
            assert.equal(store.events.length, 0);
            assert.equal(store.outbox.length, 0);
        });
    });

    describe("Authorization and backward compatibility", () => {
        it("rejects non-ADMIN user in service layer", async () => {
            const { deps } = createInMemoryEnv(makeActiveAsset());

            await assert.rejects(
                () => revokeAssetService(ASSET_ID, VALID_EVIDENCE_HASH, ISSUER_USER, deps),
                (err) => err.code === "FORBIDDEN" && err.statusCode === 403
            );

            await assert.rejects(
                () => revokeAssetService(ASSET_ID, VALID_EVIDENCE_HASH, null, deps),
                (err) => err.code === "FORBIDDEN" && err.statusCode === 403
            );
        });

        it("requireRole('ADMIN') blocks unauthorized roles and allows ADMIN", () => {
            const middleware = requireRole("ADMIN");
            let statusCode;
            let body;
            let nextCalled = false;

            const res = {
                status(code) {
                    statusCode = code;
                    return this;
                },
                json(payload) {
                    body = payload;
                    return this;
                },
            };

            middleware({ user: ISSUER_USER }, res, () => {
                nextCalled = true;
            });
            assert.equal(nextCalled, false);
            assert.equal(statusCode, 403);
            assert.equal(body.success, false);

            middleware({ user: ADMIN_USER }, res, () => {
                nextCalled = true;
            });
            assert.equal(nextCalled, true);
        });

        it("rejects unauthenticated POST /api/assets/:id/revoke with 401", async () => {
            const server = await new Promise((resolve) => {
                const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
            });

            try {
                const { port } = server.address();
                const response = await fetch(
                    `http://127.0.0.1:${port}/api/assets/${ASSET_ID}/revoke`,
                    {
                        method: "POST",
                        headers: { "content-type": "application/json" },
                        body: JSON.stringify({ evidenceHash: VALID_EVIDENCE_HASH }),
                    }
                );
                const payload = await response.json();

                assert.equal(response.status, 401);
                assert.equal(payload.success, false);
            } finally {
                await new Promise((resolve) => server.close(resolve));
            }
        });

        it("blocks direct transition to revoked via generic updateAssetStatusService", async () => {
            await assert.rejects(
                () => updateAssetStatusService(ASSET_ID, "revoked", ADMIN_USER),
                (error) =>
                    error.statusCode === 409 &&
                    /POST \/api\/assets\/:id\/revoke/.test(error.message)
            );
        });
    });
});
