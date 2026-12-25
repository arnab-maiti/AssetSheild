import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ethers } from "ethers";

import { BlockchainError, EXPECTED_CHAIN_ID } from "../../src/config/blockchain.js";
import { generateHash } from "../../src/utils/hash.js";
import {
    compareHashesTimingSafe,
    evaluateAssetVerificationStatus,
    verifyAssetDocumentService,
    verifyAssetService,
} from "../../src/services/verify.service.js";
import { verifyAssetData } from "../../src/controllers/verify.controller.js";

const ASSET_CONTRACT = ethers.getAddress(
    "0x1c41ca43a8ba97940590994b00921b0ae787208f"
);
const REGISTRY_ADDRESS = ethers.Wallet.createRandom().address;
const NFT_OWNER = ethers.Wallet.createRandom().address;
const DOC_BUFFER = Buffer.from("AssetShield genuine certificate content");
const DOC_HASH = generateHash(DOC_BUFFER);
const OTHER_BUFFER = Buffer.from("AssetShield tampered certificate content");
const METADATA_URI = "ipfs://assetshield-metadata-1";
const NOW = new Date("2026-12-25T00:00:00.000Z");
const FUTURE_EXPIRY = new Date("2027-12-25T00:00:00.000Z");
const PAST_EXPIRY = new Date("2025-12-25T00:00:00.000Z");

function makeAsset(overrides = {}) {
    return {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        token_id: "1",
        title: "Test Degree Certificate",
        status: "active",
        issued_by: "11111111-1111-4111-8111-111111111111",
        issued_at: new Date("2026-01-01T00:00:00.000Z"),
        expiry_date: FUTURE_EXPIRY,
        document_hash: DOC_HASH,
        metadata_uri: METADATA_URI,
        tx_hash: "0x" + "b".repeat(64),
        ...overrides,
    };
}

function createDeps(asset, overrides = {}) {
    const provider = {
        getNetwork: async () => ({ chainId: EXPECTED_CHAIN_ID }),
        getCode: async () => "0x60806040",
        ...(overrides.provider ?? {}),
    };

    const assetContract = {
        target: ASSET_CONTRACT,
        ownerOf: async () => NFT_OWNER,
        tokenURI: async () => METADATA_URI,
        ...(overrides.assetContract ?? {}),
    };

    const registryContract = {
        target: REGISTRY_ADDRESS,
        isRevoked: async () => false,
        revocations: async () => ({
            revoked: false,
            revokedAt: 0n,
            evidenceHash: ethers.ZeroHash,
        }),
        ...(overrides.registryContract ?? {}),
    };

    return {
        Asset: {
            findOne: async () => asset,
        },
        getReadProvider: () => provider,
        getAssetReadContract: () => assetContract,
        getRegistryReadContract: () => registryContract,
        validateNetwork: async (p) => {
            const net = await p.getNetwork();
            if (net.chainId !== EXPECTED_CHAIN_ID) {
                throw new BlockchainError("WRONG_CHAIN_ID", "Wrong network");
            }
            return net;
        },
        now: () => NOW,
        ...(overrides.deps ?? {}),
    };
}

describe("Phase 6 - Verification Security & DB/On-Chain Status Validation", () => {
    describe("Centralized status validation", () => {
        it("accepts active asset with future or null expiry and rejects invalid statuses and malformed expiry", () => {
            assert.equal(
                evaluateAssetVerificationStatus(makeAsset({ expiry_date: FUTURE_EXPIRY }), NOW)
                    .eligible,
                true
            );
            assert.equal(
                evaluateAssetVerificationStatus(makeAsset({ expiry_date: null }), NOW).eligible,
                true
            );
            assert.equal(
                evaluateAssetVerificationStatus(makeAsset({ expiry_date: PAST_EXPIRY }), NOW)
                    .code,
                "ASSET_EXPIRED"
            );
            assert.equal(
                evaluateAssetVerificationStatus(makeAsset({ expiry_date: "not-a-date" }), NOW)
                    .code,
                "INVALID_EXPIRY_DATE"
            );

            assert.equal(
                evaluateAssetVerificationStatus(makeAsset({ status: "revoked" }), NOW).code,
                "ASSET_REVOKED"
            );
            assert.equal(
                evaluateAssetVerificationStatus(makeAsset({ status: "expired" }), NOW).code,
                "ASSET_EXPIRED"
            );
            assert.equal(
                evaluateAssetVerificationStatus(makeAsset({ status: "suspended" }), NOW).code,
                "ASSET_SUSPENDED"
            );
            assert.equal(
                evaluateAssetVerificationStatus(makeAsset({ status: "fraud_detected" }), NOW)
                    .code,
                "ASSET_FRAUD_DETECTED"
            );
            assert.equal(
                evaluateAssetVerificationStatus(makeAsset({ status: "pending_mint" }), NOW).code,
                "ASSET_PENDING_MINT"
            );
            assert.equal(
                evaluateAssetVerificationStatus(makeAsset({ status: "mint_failed" }), NOW).code,
                "ASSET_MINT_FAILED"
            );
        });

        it("compares normalized SHA-256 hashes safely", () => {
            assert.equal(compareHashesTimingSafe(DOC_HASH, "0x" + DOC_HASH.toUpperCase()), true);
            assert.equal(compareHashesTimingSafe(DOC_HASH, "f".repeat(64)), false);
            assert.equal(compareHashesTimingSafe(DOC_HASH, "invalid"), false);
            assert.equal(compareHashesTimingSafe(null, DOC_HASH), false);
        });
    });

    describe("Public NFT verification (fail-closed, read-only)", () => {
        it("1. verifies active asset with all checks passing and hides sensitive fields", async () => {
            const asset = makeAsset();
            const result = await verifyAssetService("1", createDeps(asset));

            assert.equal(result.verified, true);
            assert.equal(result.code, "VERIFIED");
            assert.equal(result.httpStatus, 200);
            assert.equal(result.blockchain.owner, NFT_OWNER);
            assert.equal(result.blockchain.metadata_uri, METADATA_URI);
            assert.deepEqual(result.revocation, { checked: true, revoked: false });
            assert.equal(result.asset.issued_by, undefined);
        });

        it("3-8. rejects revoked, expired, suspended, fraud_detected, pending_mint, and mint_failed assets", async () => {
            const cases = [
                { status: "revoked", code: "ASSET_REVOKED", httpStatus: 409 },
                { status: "expired", code: "ASSET_EXPIRED", httpStatus: 410 },
                { status: "suspended", code: "ASSET_SUSPENDED", httpStatus: 422 },
                { status: "fraud_detected", code: "ASSET_FRAUD_DETECTED", httpStatus: 422 },
                { status: "pending_mint", code: "ASSET_PENDING_MINT", httpStatus: 422 },
                { status: "mint_failed", code: "ASSET_MINT_FAILED", httpStatus: 422 },
            ];

            for (const c of cases) {
                const result = await verifyAssetService(
                    "1",
                    createDeps(makeAsset({ status: c.status }))
                );
                assert.equal(result.verified, false);
                assert.equal(result.code, c.code);
                assert.equal(result.httpStatus, c.httpStatus);
            }
        });

        it("9. throws 404 when asset is missing", async () => {
            await assert.rejects(
                () => verifyAssetService("999", createDeps(null)),
                (err) => err.statusCode === 404 && err.code === "ASSET_NOT_FOUND"
            );
        });

        it("10. fails closed when stored token_id is missing", async () => {
            const result = await verifyAssetService(
                "1",
                createDeps(makeAsset({ token_id: null }))
            );
            assert.equal(result.verified, false);
            assert.equal(result.code, "MISSING_TOKEN_ID");
            assert.equal(result.httpStatus, 422);
        });

        it("11. fails closed when Asset contract address is invalid", async () => {
            const result = await verifyAssetService(
                "1",
                createDeps(makeAsset(), {
                    deps: {
                        getAssetReadContract: () => {
                            throw new BlockchainError(
                                "INVALID_CONTRACT_ADDRESS",
                                "bad contract address"
                            );
                        },
                    },
                })
            );
            assert.equal(result.verified, false);
            assert.equal(result.code, "INVALID_CONTRACT_ADDRESS");
            assert.equal(result.httpStatus, 500);
        });

        it("12. returns 404 NFT_NOT_FOUND when token does not exist on-chain", async () => {
            const result = await verifyAssetService(
                "1",
                createDeps(makeAsset(), {
                    assetContract: {
                        ownerOf: async () => {
                            throw new Error("ERC721NonexistentToken(1)");
                        },
                    },
                })
            );
            assert.equal(result.verified, false);
            assert.equal(result.code, "NFT_NOT_FOUND");
            assert.equal(result.httpStatus, 404);
        });

        it("13. fails closed with 503 when NFT owner lookup fails due to RPC error", async () => {
            const secretUrl = "https://rpc.example.invalid/super-secret";
            const result = await verifyAssetService(
                "1",
                createDeps(makeAsset(), {
                    assetContract: {
                        ownerOf: async () => {
                            throw new Error(`timeout calling ${secretUrl}`);
                        },
                    },
                })
            );
            assert.equal(result.verified, false);
            assert.equal(result.code, "NFT_OWNER_LOOKUP_FAILED");
            assert.equal(result.httpStatus, 503);
            assert.ok(!result.reason.includes(secretUrl));
        });

        it("14. rejects asset when RevocationRegistry confirms revoked on-chain", async () => {
            const evHash = "0x" + "c".repeat(64);
            const result = await verifyAssetService(
                "1",
                createDeps(makeAsset(), {
                    registryContract: {
                        isRevoked: async () => true,
                        revocations: async () => ({
                            revoked: true,
                            revokedAt: 1700000000n,
                            evidenceHash: evHash,
                        }),
                    },
                })
            );
            assert.equal(result.verified, false);
            assert.equal(result.code, "ONCHAIN_REVOKED");
            assert.equal(result.status, "revoked");
            assert.equal(result.httpStatus, 409);
            assert.equal(result.revocation.checked, true);
            assert.equal(result.revocation.revoked, true);
            assert.equal(result.revocation.evidence_hash, evHash);
        });

        it("15. passes when RevocationRegistry reports not revoked", async () => {
            const result = await verifyAssetService("1", createDeps(makeAsset()));
            assert.equal(result.verified, true);
            assert.equal(result.revocation.checked, true);
            assert.equal(result.revocation.revoked, false);
        });

        it("16. fails closed (503) when RevocationRegistry address is missing", async () => {
            const result = await verifyAssetService(
                "1",
                createDeps(makeAsset(), {
                    deps: {
                        getRegistryReadContract: () => {
                            throw new BlockchainError(
                                "MISSING_REGISTRY_ADDRESS",
                                "REVOCATION_REGISTRY_ADDRESS is required"
                            );
                        },
                    },
                })
            );
            assert.equal(result.verified, false);
            assert.equal(result.code, "REGISTRY_NOT_CONFIGURED");
            assert.equal(result.httpStatus, 503);
            assert.equal(result.revocation.checked, false);
            assert.equal(result.revocation.status, "unavailable");
        });

        it("17. fails closed (503) when RevocationRegistry RPC call fails", async () => {
            const result = await verifyAssetService(
                "1",
                createDeps(makeAsset(), {
                    registryContract: {
                        isRevoked: async () => {
                            throw new Error("RPC 503");
                        },
                    },
                })
            );
            assert.equal(result.verified, false);
            assert.equal(result.code, "REGISTRY_UNAVAILABLE");
            assert.equal(result.httpStatus, 503);
        });

        it("18. fails closed (503) on general blockchain RPC failure", async () => {
            const result = await verifyAssetService(
                "1",
                createDeps(makeAsset(), {
                    deps: {
                        validateNetwork: async () => {
                            throw new BlockchainError(
                                "RPC_CONNECTION_ERROR",
                                "Unable to connect"
                            );
                        },
                    },
                })
            );
            assert.equal(result.verified, false);
            assert.equal(result.code, "RPC_UNAVAILABLE");
            assert.equal(result.httpStatus, 503);
        });

        it("21. works without PRIVATE_KEY set in environment", async () => {
            const prevKey = process.env.PRIVATE_KEY;
            delete process.env.PRIVATE_KEY;
            try {
                const result = await verifyAssetService("1", createDeps(makeAsset()));
                assert.equal(result.verified, true);
            } finally {
                if (prevKey !== undefined) {
                    process.env.PRIVATE_KEY = prevKey;
                }
            }
        });
    });

    describe("Document hash verification", () => {
        it("verifies active asset with matching document hash and omits file buffer", async () => {
            const result = await verifyAssetDocumentService(
                "1",
                { buffer: DOC_BUFFER },
                createDeps(makeAsset())
            );
            assert.equal(result.verified, true);
            assert.equal(result.document_match, true);
            assert.equal(result.httpStatus, 200);
            assert.equal(result.buffer, undefined);
        });

        it("2 & 19. rejects active asset with mismatched document hash", async () => {
            const result = await verifyAssetDocumentService(
                "1",
                { buffer: OTHER_BUFFER },
                createDeps(makeAsset())
            );
            assert.equal(result.verified, false);
            assert.equal(result.document_match, false);
            assert.equal(result.code, "DOCUMENT_HASH_MISMATCH");
            assert.equal(result.httpStatus, 422);
        });

        it("20. rejects missing or empty uploaded document", async () => {
            await assert.rejects(
                () => verifyAssetDocumentService("1", null, createDeps(makeAsset())),
                (err) => err.statusCode === 400 && err.code === "INVALID_DOCUMENT"
            );
            await assert.rejects(
                () =>
                    verifyAssetDocumentService(
                        "1",
                        { buffer: Buffer.alloc(0) },
                        createDeps(makeAsset())
                    ),
                (err) => err.statusCode === 400 && err.code === "INVALID_DOCUMENT"
            );
        });

        it("22. never allows matching document hash to bypass DB status or registry checks", async () => {
            for (const status of [
                "revoked",
                "expired",
                "suspended",
                "fraud_detected",
                "pending_mint",
                "mint_failed",
            ]) {
                const result = await verifyAssetDocumentService(
                    "1",
                    { buffer: DOC_BUFFER },
                    createDeps(makeAsset({ status }))
                );
                assert.equal(result.document_match, true);
                assert.equal(result.verified, false);
            }

            const registryDown = await verifyAssetDocumentService(
                "1",
                { buffer: DOC_BUFFER },
                createDeps(makeAsset(), {
                    deps: {
                        getRegistryReadContract: () => {
                            throw new BlockchainError(
                                "MISSING_REGISTRY_ADDRESS",
                                "missing"
                            );
                        },
                    },
                })
            );
            assert.equal(registryDown.document_match, true);
            assert.equal(registryDown.verified, false);
            assert.equal(registryDown.code, "REGISTRY_NOT_CONFIGURED");
            assert.equal(registryDown.httpStatus, 503);
        });
    });

    describe("Controller input validation", () => {
        it("rejects zero or non-numeric tokenId with HTTP 400", async () => {
            for (const badId of ["0", "abc", "-1"]) {
                let statusCode;
                let body;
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
                await verifyAssetData({ params: { tokenId: badId } }, res);
                assert.equal(statusCode, 400);
                assert.equal(body.success, false);
            }
        });
    });
});
