import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import jwt from "jsonwebtoken";

import app from "../../src/app.js";
import Authority from "../../src/models/authority.model.js";
import Asset from "../../src/models/asset.model.js";
import AssetEvent from "../../src/models/assetEvent.model.js";
import BlockchainOutbox from "../../src/models/blockchainOutbox.model.js";
import { googleLogin } from "../../src/controllers/auth.controller.js";
import {
    GoogleAuthError,
    verifyGoogleIdToken,
} from "../../src/services/googleAuth.service.js";

const TEST_JWT_SECRET = "phase9-test-jwt-secret-at-least-32-bytes-long";
const TEST_GOOGLE_CLIENT_ID = "123456789-test.apps.googleusercontent.com";
const ADMIN_ID = "11111111-1111-4111-8111-111111111111";
const ISSUER_1_ID = "22222222-2222-4222-8222-222222222222";
const ISSUER_2_ID = "33333333-3333-4333-8333-333333333333";
const ASSET_1_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ASSET_2_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function signToken(sub) {
    return jwt.sign({ sub }, TEST_JWT_SECRET, {
        algorithm: "HS256",
        expiresIn: "15m",
    });
}

function makeResRecorder() {
    return {
        statusCode: 200,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(payload) {
            this.body = payload;
            return this;
        },
    };
}

const ORIGINALS = {
    jwtSecret: process.env.JWT_SECRET,
    googleClientId: process.env.GOOGLE_CLIENT_ID,
    authorityFindByPk: Authority.findByPk,
    authorityFindAndCountAll: Authority.findAndCountAll,
    assetFindAndCountAll: Asset.findAndCountAll,
    assetFindByPk: Asset.findByPk,
    assetFindAll: Asset.findAll,
    eventFindAll: AssetEvent.findAll,
    eventFindAndCountAll: AssetEvent.findAndCountAll,
    outboxFindAll: BlockchainOutbox.findAll,
};

describe("Phase 9 - Google Sign-In Token Verification", () => {
    const futureExp = Math.floor(Date.now() / 1000) + 3600;

    it("verifies a valid Google ID token payload", async () => {
        const identity = await verifyGoogleIdToken("valid-id-token", {
            clientId: TEST_GOOGLE_CLIENT_ID,
            verifyIdToken: async () => ({
                iss: "https://accounts.google.com",
                aud: TEST_GOOGLE_CLIENT_ID,
                exp: futureExp,
                sub: "google-sub-001",
                email: "Issuer@Example.com",
                email_verified: true,
                name: "Test Google Issuer",
            }),
        });

        assert.deepEqual(identity, {
            sub: "google-sub-001",
            email: "issuer@example.com",
            name: "Test Google Issuer",
            emailVerified: true,
        });
    });

    it("rejects missing token, bad issuer, bad audience, expired token, and unverified email", async () => {
        await assert.rejects(
            () => verifyGoogleIdToken("", { clientId: TEST_GOOGLE_CLIENT_ID }),
            (e) => e instanceof GoogleAuthError && e.code === "INVALID_GOOGLE_TOKEN"
        );

        await assert.rejects(
            () =>
                verifyGoogleIdToken("t", {
                    clientId: TEST_GOOGLE_CLIENT_ID,
                    verifyIdToken: async () => ({
                        iss: "https://evil.example.com",
                        aud: TEST_GOOGLE_CLIENT_ID,
                        exp: futureExp,
                        sub: "s",
                        email: "a@b.com",
                        email_verified: true,
                    }),
                }),
            (e) => e.code === "INVALID_GOOGLE_ISSUER"
        );

        await assert.rejects(
            () =>
                verifyGoogleIdToken("t", {
                    clientId: TEST_GOOGLE_CLIENT_ID,
                    verifyIdToken: async () => ({
                        iss: "https://accounts.google.com",
                        aud: "wrong-audience",
                        exp: futureExp,
                        sub: "s",
                        email: "a@b.com",
                        email_verified: true,
                    }),
                }),
            (e) => e.code === "INVALID_GOOGLE_AUDIENCE"
        );

        await assert.rejects(
            () =>
                verifyGoogleIdToken("t", {
                    clientId: TEST_GOOGLE_CLIENT_ID,
                    verifyIdToken: async () => ({
                        iss: "https://accounts.google.com",
                        aud: TEST_GOOGLE_CLIENT_ID,
                        exp: Math.floor(Date.now() / 1000) - 60,
                        sub: "s",
                        email: "a@b.com",
                        email_verified: true,
                    }),
                }),
            (e) => e.code === "EXPIRED_GOOGLE_TOKEN"
        );

        await assert.rejects(
            () =>
                verifyGoogleIdToken("t", {
                    clientId: TEST_GOOGLE_CLIENT_ID,
                    verifyIdToken: async () => ({
                        iss: "https://accounts.google.com",
                        aud: TEST_GOOGLE_CLIENT_ID,
                        exp: futureExp,
                        sub: "s",
                        email: "a@b.com",
                        email_verified: false,
                    }),
                }),
            (e) => e.code === "EMAIL_NOT_VERIFIED" && e.statusCode === 403
        );
    });
});

describe("Phase 9 - Google Account Linking Policy", () => {
    before(() => {
        process.env.JWT_SECRET = TEST_JWT_SECRET;
    });

    after(() => {
        if (ORIGINALS.jwtSecret === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = ORIGINALS.jwtSecret;
    });

    it("issues HS256 JWT for approved existing Google identity", async () => {
        const res = makeResRecorder();
        await googleLogin(
            { body: { credential: "tok" } },
            res,
            {
                verifyGoogleIdToken: async () => ({
                    sub: "sub-approved",
                    email: "approved@example.com",
                    name: "Approved Google",
                }),
                Authority: {
                    findOne: async ({ where }) =>
                        where.google_sub === "sub-approved"
                            ? {
                                  id: ISSUER_1_ID,
                                  name: "Approved Google",
                                  email: "approved@example.com",
                                  role: "ISSUER",
                                  is_active: true,
                              }
                            : null,
                },
            }
        );

        assert.equal(res.statusCode, 200);
        assert.equal(res.body.success, true);
        assert.ok(res.body.data.token);
        const decoded = jwt.verify(res.body.data.token, TEST_JWT_SECRET, {
            algorithms: ["HS256"],
        });
        assert.equal(decoded.sub, ISSUER_1_ID);
    });

    it("refuses silent email linking to an existing password account (409)", async () => {
        const res = makeResRecorder();
        await googleLogin(
            { body: { credential: "tok" } },
            res,
            {
                verifyGoogleIdToken: async () => ({
                    sub: "new-sub",
                    email: "existing@example.com",
                    name: "Existing",
                }),
                Authority: {
                    findOne: async ({ where }) => {
                        if (where.google_sub) return null;
                        if (where.email === "existing@example.com") {
                            return { id: ISSUER_1_ID, auth_provider: "local" };
                        }
                        return null;
                    },
                },
            }
        );

        assert.equal(res.statusCode, 409);
        assert.equal(res.body.code, "ACCOUNT_LINK_REQUIRED");
    });

    it("registers brand-new Google users as unapproved ISSUER (202), never ADMIN", async () => {
        let createdPayload = null;
        const res = makeResRecorder();
        await googleLogin(
            { body: { credential: "tok" } },
            res,
            {
                verifyGoogleIdToken: async () => ({
                    sub: "brand-new-sub",
                    email: "newuser@example.com",
                    name: "New Google User",
                }),
                Authority: {
                    findOne: async () => null,
                    create: async (data) => {
                        createdPayload = data;
                        return { id: crypto.randomUUID(), ...data };
                    },
                },
            }
        );

        assert.equal(res.statusCode, 202);
        assert.equal(res.body.code, "ACCOUNT_PENDING_APPROVAL");
        assert.equal(createdPayload.role, "ISSUER");
        assert.equal(createdPayload.is_active, false);
        assert.equal(createdPayload.password_hash, null);
        assert.equal(createdPayload.auth_provider, "google");
    });

    it("returns 503 GOOGLE_SCHEMA_MIGRATION_REQUIRED when migration 005 is not applied yet", async () => {
        const res = makeResRecorder();
        await googleLogin(
            { body: { credential: "tok" } },
            res,
            {
                verifyGoogleIdToken: async () => ({
                    sub: "sub-x",
                    email: "x@example.com",
                    name: "X",
                }),
                Authority: {
                    findOne: async () => {
                        const err = new Error("column google_sub does not exist");
                        err.parent = { code: "42703" };
                        throw err;
                    },
                },
            }
        );

        assert.equal(res.statusCode, 503);
        assert.equal(res.body.code, "GOOGLE_SCHEMA_MIGRATION_REQUIRED");
    });
});

describe("Phase 9 - Asset, Dashboard, Events & Issuer Read APIs", () => {
    let server;
    let baseUrl;
    let authorities;
    let assets;
    let events;
    let outbox;

    before(async () => {
        process.env.JWT_SECRET = TEST_JWT_SECRET;
        delete process.env.GOOGLE_CLIENT_ID;

        authorities = new Map([
            [
                ADMIN_ID,
                {
                    id: ADMIN_ID,
                    name: "Admin",
                    email: "admin@test.local",
                    role: "ADMIN",
                    is_active: true,
                    wallet_address: null,
                },
            ],
            [
                ISSUER_1_ID,
                {
                    id: ISSUER_1_ID,
                    name: "Issuer One",
                    email: "issuer1@test.local",
                    role: "ISSUER",
                    is_active: true,
                    wallet_address: "0x1111111111111111111111111111111111111111",
                    password_hash: "SECRET_HASH",
                    google_sub: "SECRET_SUB",
                },
            ],
            [
                ISSUER_2_ID,
                {
                    id: ISSUER_2_ID,
                    name: "Issuer Two",
                    email: "issuer2@test.local",
                    role: "ISSUER",
                    is_active: false,
                    wallet_address: null,
                },
            ],
        ]);

        assets = [
            {
                id: ASSET_1_ID,
                title: "Degree One",
                status: "active",
                token_id: "1",
                issued_by: ISSUER_1_ID,
                document_hash: "a".repeat(64),
                created_at: new Date(),
            },
            {
                id: ASSET_2_ID,
                title: "Degree Two",
                status: "revoked",
                token_id: "2",
                issued_by: ISSUER_2_ID,
                document_hash: "b".repeat(64),
                created_at: new Date(),
            },
        ];

        events = [
            {
                id: crypto.randomUUID(),
                asset_id: ASSET_1_ID,
                event_type: "asset_minted",
                performed_by: ISSUER_1_ID,
                metadata: { token_id: "1" },
                created_at: new Date(),
            },
            {
                id: crypto.randomUUID(),
                asset_id: ASSET_2_ID,
                event_type: "asset_revocation_requested",
                performed_by: ADMIN_ID,
                metadata: {},
                created_at: new Date(),
            },
        ];

        outbox = [
            {
                id: crypto.randomUUID(),
                asset_id: ASSET_2_ID,
                event_type: "ASSET_REVOCATION_REQUESTED",
                dedupe_key: `ASSET_REVOCATION_REQUESTED:${ASSET_2_ID}`,
                status: "pending",
                attempts: 0,
                last_error: null,
                created_at: new Date(),
            },
        ];

        server = await new Promise((resolve) => {
            const instance = app.listen(0, "127.0.0.1", () => resolve(instance));
        });
        baseUrl = `http://127.0.0.1:${server.address().port}`;
    });

    beforeEach(() => {
        Authority.findByPk = async (id) => authorities.get(id) ?? null;
        Authority.findAndCountAll = async ({ where, attributes }) => {
            const rows = [...authorities.values()].filter((row) => {
                if (where.role && row.role !== where.role) return false;
                if (where.is_active !== undefined && row.is_active !== where.is_active) {
                    return false;
                }
                return true;
            });
            const projected = rows.map((row) =>
                Object.fromEntries(attributes.map((k) => [k, row[k]]))
            );
            return { rows: projected, count: projected.length };
        };

        Asset.findAndCountAll = async ({ where }) => {
            const rows = assets.filter((row) => {
                if (where.issued_by && row.issued_by !== where.issued_by) return false;
                if (where.status && row.status !== where.status) return false;
                return true;
            });
            return { rows, count: rows.length };
        };

        Asset.findByPk = async (id) => assets.find((a) => a.id === id) ?? null;

        Asset.findAll = async ({ where, group }) => {
            const filtered = assets.filter((row) => {
                if (where?.issued_by && row.issued_by !== where.issued_by) return false;
                return true;
            });
            if (group) {
                const counts = new Map();
                for (const row of filtered) {
                    counts.set(row.status, (counts.get(row.status) || 0) + 1);
                }
                return [...counts.entries()].map(([status, count]) => ({ status, count }));
            }
            return filtered;
        };

        AssetEvent.findAll = async ({ where }) =>
            events.filter((e) => !where?.asset_id || e.asset_id === where.asset_id);

        AssetEvent.findAndCountAll = async ({ where }) => {
            const rows = events.filter((e) => {
                if (where?.event_type && e.event_type !== where.event_type) return false;
                return true;
            });
            return { rows, count: rows.length };
        };

        BlockchainOutbox.findAll = async ({ where, group }) => {
            if (group) {
                return [{ status: "pending", count: 1 }];
            }
            return outbox.filter((o) => !where?.asset_id || o.asset_id === where.asset_id);
        };
    });

    after(async () => {
        Authority.findByPk = ORIGINALS.authorityFindByPk;
        Authority.findAndCountAll = ORIGINALS.authorityFindAndCountAll;
        Asset.findAndCountAll = ORIGINALS.assetFindAndCountAll;
        Asset.findByPk = ORIGINALS.assetFindByPk;
        Asset.findAll = ORIGINALS.assetFindAll;
        AssetEvent.findAll = ORIGINALS.eventFindAll;
        AssetEvent.findAndCountAll = ORIGINALS.eventFindAndCountAll;
        BlockchainOutbox.findAll = ORIGINALS.outboxFindAll;
        if (ORIGINALS.jwtSecret === undefined) delete process.env.JWT_SECRET;
        else process.env.JWT_SECRET = ORIGINALS.jwtSecret;
        if (ORIGINALS.googleClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
        else process.env.GOOGLE_CLIENT_ID = ORIGINALS.googleClientId;

        if (server) {
            await new Promise((resolve) => server.close(resolve));
        }
    });

    it("scopes GET /api/assets by role (ADMIN sees all, ISSUER sees own)", async () => {
        const unauth = await fetch(`${baseUrl}/api/assets`);
        assert.equal(unauth.status, 401);

        const adminRes = await fetch(`${baseUrl}/api/assets`, {
            headers: { authorization: `Bearer ${signToken(ADMIN_ID)}` },
        });
        const adminBody = await adminRes.json();
        assert.equal(adminRes.status, 200);
        assert.equal(adminBody.data.items.length, 2);

        const issuerRes = await fetch(`${baseUrl}/api/assets`, {
            headers: { authorization: `Bearer ${signToken(ISSUER_1_ID)}` },
        });
        const issuerBody = await issuerRes.json();
        assert.equal(issuerRes.status, 200);
        assert.equal(issuerBody.data.items.length, 1);
        assert.equal(issuerBody.data.items[0].id, ASSET_1_ID);
    });

    it("enforces ownership on GET /api/assets/:id and returns events + outbox for ADMIN", async () => {
        const badUuid = await fetch(`${baseUrl}/api/assets/bad-id`, {
            headers: { authorization: `Bearer ${signToken(ADMIN_ID)}` },
        });
        assert.equal(badUuid.status, 400);

        const forbidden = await fetch(`${baseUrl}/api/assets/${ASSET_2_ID}`, {
            headers: { authorization: `Bearer ${signToken(ISSUER_1_ID)}` },
        });
        assert.equal(forbidden.status, 403);

        const detailRes = await fetch(`${baseUrl}/api/assets/${ASSET_2_ID}`, {
            headers: { authorization: `Bearer ${signToken(ADMIN_ID)}` },
        });
        const detailBody = await detailRes.json();
        assert.equal(detailRes.status, 200);
        assert.equal(detailBody.data.asset.id, ASSET_2_ID);
        assert.equal(detailBody.data.outbox.length, 1);
    });

    it("returns real aggregated stats on GET /api/dashboard/stats", async () => {
        const res = await fetch(`${baseUrl}/api/dashboard/stats`, {
            headers: { authorization: `Bearer ${signToken(ADMIN_ID)}` },
        });
        const body = await res.json();
        assert.equal(res.status, 200);
        assert.equal(body.data.total_assets, 2);
        assert.equal(body.data.by_status.active, 1);
        assert.equal(body.data.by_status.revoked, 1);
        assert.equal(body.data.outbox.pending, 1);
        assert.ok(Array.isArray(body.data.recent_events));
    });

    it("returns paginated audit events on GET /api/events", async () => {
        const res = await fetch(`${baseUrl}/api/events?eventType=asset_minted`, {
            headers: { authorization: `Bearer ${signToken(ADMIN_ID)}` },
        });
        const body = await res.json();
        assert.equal(res.status, 200);
        assert.equal(body.data.items.length, 1);
        assert.equal(body.data.items[0].event_type, "asset_minted");
    });

    it("restricts GET /api/auth/issuers to ADMIN and omits password_hash/google_sub", async () => {
        const issuerRes = await fetch(`${baseUrl}/api/auth/issuers`, {
            headers: { authorization: `Bearer ${signToken(ISSUER_1_ID)}` },
        });
        assert.equal(issuerRes.status, 403);

        const adminRes = await fetch(`${baseUrl}/api/auth/issuers`, {
            headers: { authorization: `Bearer ${signToken(ADMIN_ID)}` },
        });
        const body = await adminRes.json();
        assert.equal(adminRes.status, 200);
        assert.equal(body.data.items.length, 2);
        assert.equal(body.data.items[0].password_hash, undefined);
        assert.equal(body.data.items[0].google_sub, undefined);
    });

    it("returns 503 on POST /api/auth/google when GOOGLE_CLIENT_ID is unconfigured", async () => {
        const res = await fetch(`${baseUrl}/api/auth/google`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ credential: "fake-token" }),
        });
        const body = await res.json();
        assert.equal(res.status, 503);
        assert.equal(body.code, "GOOGLE_AUTH_NOT_CONFIGURED");
    });
});
