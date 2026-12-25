import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { ethers } from "ethers";
import { UniqueConstraintError } from "sequelize";

import app from "../../src/app.js";
import sequelize from "../../src/config/db.js";
import Authority from "../../src/models/authority.model.js";
import Asset from "../../src/models/asset.model.js";
import AssetEvent from "../../src/models/assetEvent.model.js";
import BlockchainOutbox from "../../src/models/blockchainOutbox.model.js";
import { resetBlockchainCache } from "../../src/config/blockchain.js";
import { hasValidFileSignature } from "../../src/middleware/upload.js";
import { createRateLimiter } from "../../src/middleware/rateLimit.js";
import { REVOCATION_OUTBOX_EVENT_TYPE } from "../../src/services/revocation.service.js";

const TEST_JWT_SECRET = "phase7-test-jwt-secret-at-least-32-bytes-long";
const ADMIN_ID = "11111111-1111-4111-8111-111111111111";
const ISSUER_ID = "22222222-2222-4222-8222-222222222222";
const ASSET_ID_ACTIVE = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ASSET_ID_REVOKED = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ASSET_ID_PENDING = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const VALID_EVIDENCE_HASH =
    "0x" + crypto.createHash("sha256").update("phase7-evidence").digest("hex");
const ASSET_CONTRACT = "0x1c41ca43a8ba97940590994b00921b0ae787208f";
const TEST_WALLET = ethers.Wallet.createRandom().address;

const ORIGINAL_ENV = {
    JWT_SECRET: process.env.JWT_SECRET,
    SEPOLIA_RPC_URL: process.env.SEPOLIA_RPC_URL,
    RPC_URL: process.env.RPC_URL,
    ASSET_CONTRACT_ADDRESS: process.env.ASSET_CONTRACT_ADDRESS,
    CONTRACT_ADDRESS: process.env.CONTRACT_ADDRESS,
    REVOCATION_REGISTRY_ADDRESS: process.env.REVOCATION_REGISTRY_ADDRESS,
    PRIVATE_KEY: process.env.PRIVATE_KEY,
};

const ORIGINALS = {
    authorityFindByPk: Authority.findByPk,
    assetFindByPk: Asset.findByPk,
    assetFindOne: Asset.findOne,
    assetEventCreate: AssetEvent.create,
    outboxCreate: BlockchainOutbox.create,
    transaction: sequelize.transaction,
};

function signToken(sub, algorithm = "HS256") {
    return jwt.sign({ sub }, TEST_JWT_SECRET, {
        algorithm,
        expiresIn: "15m",
    });
}

describe("Phase 7 - API Integration & Security Tests", () => {
    let server;
    let baseUrl;
    let state;
    let txLock;

    before(async () => {
        process.env.JWT_SECRET = TEST_JWT_SECRET;
        process.env.SEPOLIA_RPC_URL = "https://rpc.example.invalid/phase7-test";
        process.env.ASSET_CONTRACT_ADDRESS = ASSET_CONTRACT;
        delete process.env.REVOCATION_REGISTRY_ADDRESS;
        delete process.env.PRIVATE_KEY;
        resetBlockchainCache();

        server = await new Promise((resolve) => {
            const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
        });
        baseUrl = `http://127.0.0.1:${server.address().port}`;
    });

    beforeEach(() => {
        txLock = Promise.resolve();
        state = {
            authorities: new Map([
                [
                    ADMIN_ID,
                    {
                        id: ADMIN_ID,
                        name: "Test Admin",
                        email: "admin@test.local",
                        role: "ADMIN",
                        is_active: true,
                        wallet_address: null,
                    },
                ],
                [
                    ISSUER_ID,
                    {
                        id: ISSUER_ID,
                        name: "Test Issuer",
                        email: "issuer@test.local",
                        role: "ISSUER",
                        is_active: true,
                        wallet_address: TEST_WALLET,
                    },
                ],
            ]),
            assets: new Map([
                [
                    ASSET_ID_ACTIVE,
                    {
                        id: ASSET_ID_ACTIVE,
                        title: "Active Certificate",
                        status: "active",
                        token_id: "101",
                        document_hash: "a".repeat(64),
                        metadata_uri: "ipfs://active-101",
                        issued_by: ISSUER_ID,
                        issued_at: new Date("2026-01-01T00:00:00.000Z"),
                        expiry_date: new Date("2028-01-01T00:00:00.000Z"),
                        tx_hash: "0x" + "1".repeat(64),
                    },
                ],
                [
                    ASSET_ID_REVOKED,
                    {
                        id: ASSET_ID_REVOKED,
                        title: "Revoked Certificate",
                        status: "revoked",
                        token_id: "102",
                        document_hash: "b".repeat(64),
                        metadata_uri: "ipfs://revoked-102",
                        issued_by: ISSUER_ID,
                    },
                ],
                [
                    ASSET_ID_PENDING,
                    {
                        id: ASSET_ID_PENDING,
                        title: "Pending Certificate",
                        status: "pending_mint",
                        token_id: null,
                        document_hash: "c".repeat(64),
                        metadata_uri: "ipfs://pending",
                        issued_by: ISSUER_ID,
                    },
                ],
            ]),
            events: [],
            outbox: [],
        };

        const wrapAsset = (row) => ({
            ...row,
            async save({ transaction }) {
                const target = transaction?._stage?.assets ?? state.assets;
                target.set(this.id, { ...row, ...this, save: undefined });
                return this;
            },
        });

        Authority.findByPk = async (id) => state.authorities.get(id) ?? null;

        Asset.findByPk = async (id, options = {}) => {
            const source = options.transaction?._stage?.assets ?? state.assets;
            const found = source.get(id);
            return found ? wrapAsset(found) : null;
        };

        Asset.findOne = async ({ where }) => {
            for (const asset of state.assets.values()) {
                if (where.token_id !== undefined && asset.token_id === where.token_id) {
                    return wrapAsset(asset);
                }
                if (
                    where.document_hash !== undefined &&
                    asset.document_hash === where.document_hash
                ) {
                    return wrapAsset(asset);
                }
            }
            return null;
        };

        AssetEvent.create = async (data, options = {}) => {
            const target = options.transaction?._stage?.events ?? state.events;
            const record = {
                id: crypto.randomUUID(),
                ...data,
                created_at: new Date(),
            };
            target.push(record);
            return record;
        };

        BlockchainOutbox.create = async (data, options = {}) => {
            const target = options.transaction?._stage?.outbox ?? state.outbox;
            const duplicate = target.some(
                (entry) =>
                    entry.dedupe_key === data.dedupe_key ||
                    (entry.asset_id === data.asset_id &&
                        entry.event_type === REVOCATION_OUTBOX_EVENT_TYPE)
            );
            if (duplicate) {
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
            target.push(record);
            return record;
        };

        sequelize.transaction = async (callback) => {
            let release;
            const prev = txLock;
            txLock = new Promise((resolve) => {
                release = resolve;
            });
            await prev;

            const tx = {
                LOCK: { UPDATE: "UPDATE" },
                _stage: {
                    assets: new Map(state.assets),
                    events: [...state.events],
                    outbox: [...state.outbox],
                },
            };

            try {
                const result = await callback(tx);
                state.assets = tx._stage.assets;
                state.events = tx._stage.events;
                state.outbox = tx._stage.outbox;
                return result;
            } finally {
                release();
            }
        };
    });

    after(async () => {
        Authority.findByPk = ORIGINALS.authorityFindByPk;
        Asset.findByPk = ORIGINALS.assetFindByPk;
        Asset.findOne = ORIGINALS.assetFindOne;
        AssetEvent.create = ORIGINALS.assetEventCreate;
        BlockchainOutbox.create = ORIGINALS.outboxCreate;
        sequelize.transaction = ORIGINALS.transaction;
        resetBlockchainCache();

        for (const [key, value] of Object.entries(ORIGINAL_ENV)) {
            if (value === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = value;
            }
        }

        if (server) {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    it("returns security headers and healthy status on GET /api/health", async () => {
        const res = await fetch(`${baseUrl}/api/health`);
        const body = await res.json();

        assert.equal(res.status, 200);
        assert.equal(body.success, true);
        assert.equal(res.headers.get("x-content-type-options"), "nosniff");
        assert.equal(res.headers.get("x-frame-options"), "DENY");
        assert.equal(res.headers.get("referrer-policy"), "no-referrer");
        assert.equal(res.headers.get("x-powered-by"), null);
    });

    it("rejects unauthorized POST /api/assets with 401", async () => {
        const res = await fetch(`${baseUrl}/api/assets`, { method: "POST" });
        assert.equal(res.status, 401);
    });

    it("rejects JWT signed with disallowed algorithm (HS384)", async () => {
        const badAlgToken = signToken(ADMIN_ID, "HS384");
        const res = await fetch(`${baseUrl}/api/assets/${ASSET_ID_ACTIVE}/revoke`, {
            method: "POST",
            headers: {
                authorization: `Bearer ${badAlgToken}`,
                "content-type": "application/json",
            },
            body: JSON.stringify({ evidenceHash: VALID_EVIDENCE_HASH }),
        });

        assert.equal(res.status, 401);
    });

    it("rejects spoofed PDF upload whose magic bytes do not match", async () => {
        const issuerToken = signToken(ISSUER_ID);
        const form = new FormData();
        form.append(
            "file",
            new Blob([Buffer.from("not-a-real-pdf")], { type: "application/pdf" }),
            "fake.pdf"
        );
        form.append("title", "Spoofed Document");
        form.append("walletAddress", TEST_WALLET);

        const res = await fetch(`${baseUrl}/api/assets`, {
            method: "POST",
            headers: { authorization: `Bearer ${issuerToken}` },
            body: form,
        });

        assert.equal(res.status, 415);
    });

    it("rejects unauthorized and non-admin revocation requests", async () => {
        const unauthRes = await fetch(`${baseUrl}/api/assets/${ASSET_ID_ACTIVE}/revoke`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ evidenceHash: VALID_EVIDENCE_HASH }),
        });
        assert.equal(unauthRes.status, 401);

        const issuerToken = signToken(ISSUER_ID);
        const issuerRes = await fetch(`${baseUrl}/api/assets/${ASSET_ID_ACTIVE}/revoke`, {
            method: "POST",
            headers: {
                authorization: `Bearer ${issuerToken}`,
                "content-type": "application/json",
            },
            body: JSON.stringify({ evidenceHash: VALID_EVIDENCE_HASH }),
        });
        assert.equal(issuerRes.status, 403);
    });

    it("allows ADMIN revocation, creates audit + single outbox event, and blocks duplicates & concurrent races", async () => {
        const adminToken = signToken(ADMIN_ID);

        const [res1, res2] = await Promise.all([
            fetch(`${baseUrl}/api/assets/${ASSET_ID_ACTIVE}/revoke`, {
                method: "POST",
                headers: {
                    authorization: `Bearer ${adminToken}`,
                    "content-type": "application/json",
                },
                body: JSON.stringify({ evidenceHash: VALID_EVIDENCE_HASH }),
            }),
            fetch(`${baseUrl}/api/assets/${ASSET_ID_ACTIVE}/revoke`, {
                method: "POST",
                headers: {
                    authorization: `Bearer ${adminToken}`,
                    "content-type": "application/json",
                },
                body: JSON.stringify({ evidenceHash: VALID_EVIDENCE_HASH }),
            }),
        ]);

        const statuses = [res1.status, res2.status].sort((a, b) => a - b);
        assert.deepEqual(statuses, [202, 409]);
        assert.equal(state.assets.get(ASSET_ID_ACTIVE).status, "revoked");
        assert.equal(state.events.length, 1);
        assert.equal(state.outbox.length, 1);
        assert.equal(state.outbox[0].event_type, REVOCATION_OUTBOX_EVENT_TYPE);
    });

    it("rejects invalid evidence hash and non-active asset revocation", async () => {
        const adminToken = signToken(ADMIN_ID);

        const badHashRes = await fetch(`${baseUrl}/api/assets/${ASSET_ID_ACTIVE}/revoke`, {
            method: "POST",
            headers: {
                authorization: `Bearer ${adminToken}`,
                "content-type": "application/json",
            },
            body: JSON.stringify({ evidenceHash: "0x" + "0".repeat(64) }),
        });
        assert.equal(badHashRes.status, 400);

        const pendingRes = await fetch(`${baseUrl}/api/assets/${ASSET_ID_PENDING}/revoke`, {
            method: "POST",
            headers: {
                authorization: `Bearer ${adminToken}`,
                "content-type": "application/json",
            },
            body: JSON.stringify({ evidenceHash: VALID_EVIDENCE_HASH }),
        });
        assert.equal(pendingRes.status, 409);

        const alreadyRevokedRes = await fetch(
            `${baseUrl}/api/assets/${ASSET_ID_REVOKED}/revoke`,
            {
                method: "POST",
                headers: {
                    authorization: `Bearer ${adminToken}`,
                    "content-type": "application/json",
                },
                body: JSON.stringify({ evidenceHash: VALID_EVIDENCE_HASH }),
            }
        );
        assert.equal(alreadyRevokedRes.status, 409);
    });

    it("blocks generic PATCH /:id/status from bypassing transactional revocation", async () => {
        const adminToken = signToken(ADMIN_ID);

        const res = await fetch(`${baseUrl}/api/assets/${ASSET_ID_ACTIVE}/status`, {
            method: "PATCH",
            headers: {
                authorization: `Bearer ${adminToken}`,
                "content-type": "application/json",
            },
            body: JSON.stringify({ newStatus: "revoked" }),
        });

        assert.equal(res.status, 409);
        assert.equal(state.assets.get(ASSET_ID_ACTIVE).status, "active");
        assert.equal(state.outbox.length, 0);
    });

    it("public verification returns 404 for missing asset, 409 for revoked asset, and fails closed without registry", async () => {
        const missingRes = await fetch(`${baseUrl}/api/verify/99999`);
        assert.equal(missingRes.status, 404);

        const revokedRes = await fetch(`${baseUrl}/api/verify/102`);
        const revokedBody = await revokedRes.json();
        assert.equal(revokedRes.status, 409);
        assert.equal(revokedBody.success, false);
        assert.equal(revokedBody.data.code, "ASSET_REVOKED");

        const activeNoRegistryRes = await fetch(`${baseUrl}/api/verify/101`);
        const activeBody = await activeNoRegistryRes.json();
        assert.equal(activeNoRegistryRes.status, 503);
        assert.equal(activeBody.success, false);
    });

    it("validates file signatures and rate limiter behavior", () => {
        assert.equal(
            hasValidFileSignature({
                originalname: "doc.pdf",
                buffer: Buffer.from("%PDF-1.4\nhello"),
            }),
            true
        );
        assert.equal(
            hasValidFileSignature({
                originalname: "doc.pdf",
                buffer: Buffer.from("MZ-fake-executable"),
            }),
            false
        );

        const limiter = createRateLimiter({ windowMs: 60000, max: 2 });
        let lastStatus = 200;
        let nextCount = 0;
        const res = {
            set() {},
            status(code) {
                lastStatus = code;
                return this;
            },
            json() {
                return this;
            },
        };
        const req = { ip: "127.0.0.1" };
        limiter(req, res, () => {
            nextCount += 1;
        });
        limiter(req, res, () => {
            nextCount += 1;
        });
        limiter(req, res, () => {
            nextCount += 1;
        });
        assert.equal(nextCount, 2);
        assert.equal(lastStatus, 429);
    });

    it("rejects malformed UUID on PATCH /api/auth/issuers/:id/approval with 400", async () => {
        const adminToken = signToken(ADMIN_ID);
        const res = await fetch(`${baseUrl}/api/auth/issuers/not-a-uuid/approval`, {
            method: "PATCH",
            headers: {
                authorization: `Bearer ${adminToken}`,
                "content-type": "application/json",
            },
            body: JSON.stringify({ isActive: true }),
        });

        assert.equal(res.status, 400);
    });
});
