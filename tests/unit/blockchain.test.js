import { after, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { ethers } from "ethers";

import {
    EXPECTED_CHAIN_ID,
    BlockchainError,
    getReadProvider,
    getSigner,
    getAssetReadContract,
    getRegistryReadContract,
    getRegistryWriteContract,
    getContract,
    validateNetwork,
    verifyOnChain,
    getMintTransactionStatus,
    resetBlockchainCache,
} from "../../src/config/blockchain.js";

const ENV_KEYS = [
    "SEPOLIA_RPC_URL",
    "RPC_URL",
    "PRIVATE_KEY",
    "ASSET_CONTRACT_ADDRESS",
    "CONTRACT_ADDRESS",
    "REVOCATION_REGISTRY_ADDRESS",
];

const ORIGINAL_ENV = Object.fromEntries(
    ENV_KEYS.map((key) => [key, process.env[key]])
);

const TEST_RPC_URL = "https://rpc.example.invalid/v1/test-key-12345";
const TEST_PRIVATE_KEY = ethers.Wallet.createRandom().privateKey;
const TEST_ASSET_ADDRESS = "0x1c41ca43a8ba97940590994b00921b0ae787208f";
const TEST_REGISTRY_ADDRESS = ethers.Wallet.createRandom().address;

function clearBlockchainEnv() {
    for (const key of ENV_KEYS) {
        delete process.env[key];
    }
}

function setBaseReadEnv() {
    clearBlockchainEnv();
    process.env.SEPOLIA_RPC_URL = TEST_RPC_URL;
    process.env.ASSET_CONTRACT_ADDRESS = TEST_ASSET_ADDRESS;
}

describe("Blockchain provider and signer architecture", () => {
    beforeEach(() => {
        resetBlockchainCache();
        clearBlockchainEnv();
    });

    after(() => {
        resetBlockchainCache();
        for (const key of ENV_KEYS) {
            if (ORIGINAL_ENV[key] === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = ORIGINAL_ENV[key];
            }
        }
    });

    it("creates and caches read provider without PRIVATE_KEY", () => {
        setBaseReadEnv();

        const first = getReadProvider();
        const second = getReadProvider();

        assert.ok(first);
        assert.equal(first, second);
        assert.equal(process.env.PRIVATE_KEY, undefined);
    });

    it("prefers SEPOLIA_RPC_URL and supports RPC_URL fallback", () => {
        process.env.RPC_URL = TEST_RPC_URL;

        const provider = getReadProvider();
        assert.ok(provider);
    });

    it("throws MISSING_RPC_URL when RPC URL is absent", () => {
        assert.throws(
            () => getReadProvider(),
            (error) =>
                error instanceof BlockchainError &&
                error.code === "MISSING_RPC_URL"
        );
    });

    it("throws MISSING_RPC_URL for malformed RPC URL without leaking value", () => {
        const badValue = "not-a-valid-secret-rpc-url";
        process.env.SEPOLIA_RPC_URL = badValue;

        assert.throws(
            () => getReadProvider(),
            (error) =>
                error instanceof BlockchainError &&
                error.code === "MISSING_RPC_URL" &&
                !error.message.includes(badValue)
        );
    });

    it("initializes signer lazily with valid PRIVATE_KEY", () => {
        setBaseReadEnv();
        process.env.PRIVATE_KEY = TEST_PRIVATE_KEY;

        const first = getSigner();
        const second = getSigner();
        const expectedAddress = new ethers.Wallet(TEST_PRIVATE_KEY).address;

        assert.equal(first, second);
        assert.equal(first.address, expectedAddress);
        assert.equal(first.provider, getReadProvider());
    });

    it("throws MISSING_PRIVATE_KEY on write operations when PRIVATE_KEY is missing", () => {
        setBaseReadEnv();
        process.env.REVOCATION_REGISTRY_ADDRESS = TEST_REGISTRY_ADDRESS;

        assert.throws(
            () => getSigner(),
            (error) =>
                error instanceof BlockchainError &&
                error.code === "MISSING_PRIVATE_KEY"
        );

        assert.throws(
            () => getContract(),
            (error) =>
                error instanceof BlockchainError &&
                error.code === "MISSING_PRIVATE_KEY"
        );

        assert.throws(
            () => getRegistryWriteContract(),
            (error) =>
                error instanceof BlockchainError &&
                error.code === "MISSING_PRIVATE_KEY"
        );
    });

    it("throws INVALID_PRIVATE_KEY without leaking secret value", () => {
        setBaseReadEnv();
        const badKey = "0xdeadbeef-invalid-key-material";
        process.env.PRIVATE_KEY = badKey;

        assert.throws(
            () => getSigner(),
            (error) =>
                error instanceof BlockchainError &&
                error.code === "INVALID_PRIVATE_KEY" &&
                !error.message.includes(badKey)
        );
    });

    it("initializes read-only Asset contract without PRIVATE_KEY or registry address", () => {
        setBaseReadEnv();

        const contract = getAssetReadContract();
        assert.equal(contract, getAssetReadContract());
        assert.equal(contract.target, ethers.getAddress(TEST_ASSET_ADDRESS));
        assert.equal(contract.runner, getReadProvider());
        assert.equal(typeof contract.ownerOf, "function");
        assert.equal(typeof contract.tokenURI, "function");
        assert.equal(typeof contract.supportsInterface, "function");
    });

    it("rejects invalid or zero contract addresses", () => {
        process.env.SEPOLIA_RPC_URL = TEST_RPC_URL;
        process.env.ASSET_CONTRACT_ADDRESS = ethers.ZeroAddress;

        assert.throws(
            () => getAssetReadContract(),
            (error) =>
                error instanceof BlockchainError &&
                error.code === "INVALID_CONTRACT_ADDRESS"
        );

        resetBlockchainCache();
        process.env.SEPOLIA_RPC_URL = TEST_RPC_URL;
        process.env.ASSET_CONTRACT_ADDRESS = "not-an-address";

        assert.throws(
            () => getAssetReadContract(),
            (error) =>
                error instanceof BlockchainError &&
                error.code === "INVALID_CONTRACT_ADDRESS"
        );

        resetBlockchainCache();
        setBaseReadEnv();
        process.env.REVOCATION_REGISTRY_ADDRESS = "invalid-registry";

        assert.throws(
            () => getRegistryReadContract(),
            (error) =>
                error instanceof BlockchainError &&
                error.code === "INVALID_CONTRACT_ADDRESS"
        );
    });

    it("throws MISSING_REGISTRY_ADDRESS when registry is not configured while Asset read still works", () => {
        setBaseReadEnv();

        assert.ok(getAssetReadContract());

        assert.throws(
            () => getRegistryReadContract(),
            (error) =>
                error instanceof BlockchainError &&
                error.code === "MISSING_REGISTRY_ADDRESS"
        );

        process.env.PRIVATE_KEY = TEST_PRIVATE_KEY;

        assert.throws(
            () => getRegistryWriteContract(),
            (error) =>
                error instanceof BlockchainError &&
                error.code === "MISSING_REGISTRY_ADDRESS"
        );
    });

    it("initializes Registry read and write contracts with expected interfaces", () => {
        setBaseReadEnv();
        process.env.REVOCATION_REGISTRY_ADDRESS = TEST_REGISTRY_ADDRESS;

        const readContract = getRegistryReadContract();
        assert.equal(readContract, getRegistryReadContract());
        assert.equal(
            readContract.target,
            ethers.getAddress(TEST_REGISTRY_ADDRESS)
        );
        assert.equal(readContract.runner, getReadProvider());
        assert.equal(typeof readContract.owner, "function");
        assert.equal(typeof readContract.authorizedRevokers, "function");
        assert.equal(typeof readContract.isRevoked, "function");
        assert.equal(typeof readContract.revocations, "function");

        process.env.PRIVATE_KEY = TEST_PRIVATE_KEY;
        const writeContract = getRegistryWriteContract();
        assert.equal(writeContract, getRegistryWriteContract());
        assert.equal(writeContract.runner, getSigner());
        assert.equal(typeof writeContract.revoke, "function");
        assert.equal(typeof writeContract.addRevoker, "function");
        assert.equal(typeof writeContract.removeRevoker, "function");
    });

    it("validates Sepolia chain ID and rejects wrong network", async () => {
        const validProvider = {
            getNetwork: async () => ({ chainId: EXPECTED_CHAIN_ID }),
        };
        const result = await validateNetwork(validProvider);
        assert.equal(result.chainId, EXPECTED_CHAIN_ID);

        const wrongProvider = {
            getNetwork: async () => ({ chainId: 1n }),
        };
        await assert.rejects(
            () => validateNetwork(wrongProvider),
            (error) =>
                error instanceof BlockchainError &&
                error.code === "WRONG_CHAIN_ID"
        );
    });

    it("sanitizes RPC URLs and private keys from provider errors", async () => {
        setBaseReadEnv();
        process.env.PRIVATE_KEY = TEST_PRIVATE_KEY;

        const leakingProvider = {
            getNetwork: async () => {
                throw new Error(
                    `Request failed for ${TEST_RPC_URL} with key ${TEST_PRIVATE_KEY}`
                );
            },
        };

        await assert.rejects(
            () => validateNetwork(leakingProvider),
            (error) =>
                error instanceof BlockchainError &&
                error.code === "RPC_CONNECTION_ERROR" &&
                !error.message.includes(TEST_RPC_URL) &&
                !error.message.includes(TEST_PRIVATE_KEY) &&
                error.message.includes("[REDACTED_URL]") &&
                error.message.includes("[REDACTED]")
        );
    });

    it("read helpers do not throw MISSING_PRIVATE_KEY when PRIVATE_KEY is absent", async () => {
        setBaseReadEnv();

        const provider = getReadProvider();
        provider.getNetwork = async () => ({ chainId: EXPECTED_CHAIN_ID });
        provider.getTransactionReceipt = async () => null;

        const txStatus = await getMintTransactionStatus("0x" + "1".repeat(64));
        assert.deepEqual(txStatus, { status: "pending" });

        const assetRead = getAssetReadContract();
        assetRead.ownerOf = async () => ethers.getAddress(TEST_ASSET_ADDRESS);
        assetRead.tokenURI = async () => "ipfs://test-uri";

        const verified = await verifyOnChain(1n);
        assert.deepEqual(verified, {
            owner: ethers.getAddress(TEST_ASSET_ADDRESS),
            metadataURI: "ipfs://test-uri",
        });
    });

    it("verifyOnChain wraps RPC errors safely without leaking RPC URL", async () => {
        setBaseReadEnv();

        const provider = getReadProvider();
        provider.getNetwork = async () => ({ chainId: EXPECTED_CHAIN_ID });

        const assetRead = getAssetReadContract();
        assetRead.ownerOf = async () => {
            throw new Error(`RPC timeout at ${TEST_RPC_URL}`);
        };

        await assert.rejects(
            () => verifyOnChain(1n),
            (error) =>
                error instanceof BlockchainError &&
                error.code === "RPC_CONNECTION_ERROR" &&
                !error.message.includes(TEST_RPC_URL)
        );
    });
});
