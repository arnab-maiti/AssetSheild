import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ethers } from "ethers";

const EXPECTED_CHAIN_ID = 11155111n;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ARTIFACT_PATH = path.resolve(
    __dirname,
    "..",
    "artifacts",
    "contracts",
    "RevocationRegistry.sol",
    "RevocationRegistry.json"
);

const REQUIRED_FUNCTIONS = [
    "owner()",
    "authorizedRevokers(address)",
    "revocations(address,uint256)",
    "isRevoked(address,uint256)",
    "addRevoker(address)",
    "removeRevoker(address)",
    "revoke(address,uint256,bytes32)",
    "transferOwnership(address)",
    "renounceOwnership()",
];

const REQUIRED_EVENTS = [
    "RevokerAdded",
    "RevokerRemoved",
    "AssetRevoked",
];

function sanitizeMessage(message) {
    return String(message || "Unknown error").replace(
        /\b(?:https?|wss?):\/\/\S+/gi,
        "[REDACTED_URL]"
    );
}

function recordCheck(results, label, passed, detail = "") {
    results.push({ label, passed, detail });
    const status = passed ? "PASS" : "FAIL";
    const suffix = detail ? ` (${detail})` : "";
    console.log(`[${status}] ${label}${suffix}`);
}

function loadAbi() {
    if (!fs.existsSync(ARTIFACT_PATH)) {
        throw new Error(
            "Compiled artifact for RevocationRegistry not found. Run `npx hardhat compile` first."
        );
    }

    const artifact = JSON.parse(fs.readFileSync(ARTIFACT_PATH, "utf8"));
    if (!Array.isArray(artifact.abi) || artifact.abi.length === 0) {
        throw new Error("Compiled RevocationRegistry artifact contains no valid ABI.");
    }

    return artifact.abi;
}

async function verifyRevocationRegistry() {
    const results = [];
    const contractAddress = process.env.REVOCATION_REGISTRY_ADDRESS?.trim();
    const rpcUrl = (
        process.env.SEPOLIA_RPC_URL || process.env.RPC_URL
    )?.trim();

    if (!contractAddress) {
        throw new Error(
            "REVOCATION_REGISTRY_ADDRESS is required in the environment."
        );
    }

    if (!ethers.isAddress(contractAddress) || contractAddress === ethers.ZeroAddress) {
        throw new Error(
            "REVOCATION_REGISTRY_ADDRESS is not a valid non-zero Ethereum address."
        );
    }

    if (!rpcUrl) {
        throw new Error(
            "SEPOLIA_RPC_URL (or RPC_URL) is required in the environment for read-only verification."
        );
    }

    const checksumAddress = ethers.getAddress(contractAddress);
    const abi = loadAbi();
    const iface = new ethers.Interface(abi);
    const provider = new ethers.JsonRpcProvider(rpcUrl);

    console.log("RevocationRegistry Read-Only Verification Report");
    console.log("Contract Address:", checksumAddress);

    try {
        // 1. Validate network chain ID
        const network = await provider.getNetwork();
        const chainOk = network.chainId === EXPECTED_CHAIN_ID;
        recordCheck(
            results,
            "Sepolia chain ID check",
            chainOk,
            `expected ${EXPECTED_CHAIN_ID}, got ${network.chainId}`
        );

        if (!chainOk) {
            throw new Error("Wrong network. Aborting further checks.");
        }

        // 2. Verify deployed bytecode exists
        const bytecode = await provider.getCode(checksumAddress);
        const hasBytecode = typeof bytecode === "string" && bytecode !== "0x" && bytecode.length > 2;
        recordCheck(
            results,
            "Deployed bytecode exists",
            hasBytecode,
            hasBytecode ? `${(bytecode.length - 2) / 2} bytes` : "no code at address"
        );

        if (!hasBytecode) {
            throw new Error("No deployed contract found at REVOCATION_REGISTRY_ADDRESS.");
        }

        // 3. Verify ABI interface completeness
        const missingFunctions = REQUIRED_FUNCTIONS.filter((sig) => {
            try {
                return !iface.getFunction(sig);
            } catch {
                return true;
            }
        });
        recordCheck(
            results,
            "ABI contains required functions",
            missingFunctions.length === 0,
            missingFunctions.length === 0
                ? `${REQUIRED_FUNCTIONS.length}/${REQUIRED_FUNCTIONS.length}`
                : `missing: ${missingFunctions.join(", ")}`
        );

        const missingEvents = REQUIRED_EVENTS.filter((name) => {
            try {
                return !iface.getEvent(name);
            } catch {
                return true;
            }
        });
        recordCheck(
            results,
            "ABI contains required events",
            missingEvents.length === 0,
            missingEvents.length === 0
                ? `${REQUIRED_EVENTS.length}/${REQUIRED_EVENTS.length}`
                : `missing: ${missingEvents.join(", ")}`
        );

        const assetRevokedEvent = iface.getEvent("AssetRevoked");
        const indexedInputs = assetRevokedEvent.inputs
            .filter((input) => input.indexed)
            .map((input) => input.name);
        const expectedIndexed = ["assetContract", "tokenId", "revokedBy"];
        const indexedOk = expectedIndexed.every((name) =>
            indexedInputs.includes(name)
        );
        recordCheck(
            results,
            "AssetRevoked indexed fields",
            indexedOk,
            `indexed: ${indexedInputs.join(", ")}`
        );

        // 4. Verify function selectors appear in deployed bytecode
        const normalizedBytecode = bytecode.toLowerCase();
        const missingSelectors = REQUIRED_FUNCTIONS.filter((sig) => {
            const selector = iface.getFunction(sig).selector.slice(2).toLowerCase();
            return !normalizedBytecode.includes(selector);
        });
        recordCheck(
            results,
            "Bytecode contains required function selectors",
            missingSelectors.length === 0,
            missingSelectors.length === 0
                ? `${REQUIRED_FUNCTIONS.length}/${REQUIRED_FUNCTIONS.length}`
                : `missing: ${missingSelectors.join(", ")}`
        );

        // 5. Perform read-only contract calls
        const contract = new ethers.Contract(checksumAddress, abi, provider);

        const owner = await contract.owner();
        const ownerValid = ethers.isAddress(owner) && owner !== ethers.ZeroAddress;
        recordCheck(
            results,
            "owner() returns valid non-zero address",
            ownerValid,
            owner
        );

        const ownerAuthorized = ownerValid
            ? await contract.authorizedRevokers(owner)
            : false;
        recordCheck(
            results,
            "authorizedRevokers(owner) is true",
            ownerAuthorized === true,
            String(ownerAuthorized)
        );

        const isZeroRevoked = await contract.isRevoked(ethers.ZeroAddress, 0n);
        recordCheck(
            results,
            "isRevoked(address(0), 0) returns boolean false",
            typeof isZeroRevoked === "boolean" && isZeroRevoked === false,
            String(isZeroRevoked)
        );

        const zeroRecord = await contract.revocations(ethers.ZeroAddress, 0n);
        const recordShapeOk =
            typeof zeroRecord.revoked === "boolean" &&
            typeof zeroRecord.revokedAt === "bigint" &&
            typeof zeroRecord.revokedBy === "string" &&
            typeof zeroRecord.evidenceHash === "string" &&
            zeroRecord.revoked === false;
        recordCheck(
            results,
            "revocations(address(0), 0) returns expected struct shape",
            recordShapeOk,
            `revoked=${zeroRecord.revoked}`
        );
    } finally {
        await provider.destroy();
    }

    const failed = results.filter((entry) => !entry.passed);
    console.log("------------------------------------------------");
    console.log(
        `Summary: ${results.length - failed.length}/${results.length} checks passed.`
    );

    if (failed.length > 0) {
        console.log("Overall Result: FAIL");
        process.exitCode = 1;
    } else {
        console.log("Overall Result: PASS");
    }
}

verifyRevocationRegistry().catch((error) => {
    console.error(
        "Verification aborted:",
        sanitizeMessage(error?.shortMessage || error?.message)
    );
    console.log("Overall Result: FAIL");
    process.exitCode = 1;
});
