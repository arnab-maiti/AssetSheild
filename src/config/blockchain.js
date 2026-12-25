import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ethers } from "ethers";

export const EXPECTED_CHAIN_ID = 11155111n;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ASSET_ARTIFACT_PATHS = [
    path.resolve(
        __dirname,
        "..",
        "..",
        "artifacts",
        "contracts",
        "Asset.sol",
        "Asset.json"
    ),
    path.resolve(__dirname, "..", "abi", "Asset.json"),
];

const REGISTRY_ARTIFACT_PATH = path.resolve(
    __dirname,
    "..",
    "..",
    "artifacts",
    "contracts",
    "RevocationRegistry.sol",
    "RevocationRegistry.json"
);

export class BlockchainError extends Error {
    constructor(code, message, options = {}) {
        super(message);
        this.name = "BlockchainError";
        this.code = code;
        this.statusCode = options.statusCode ?? 500;
        if (options.transactionHash) {
            this.transactionHash = options.transactionHash;
        }
    }
}

let cachedProvider = null;
let cachedRpcUrl = null;
let cachedValidatedProvider = null;

let cachedSigner = null;
let cachedSignerKey = null;
let cachedSignerProvider = null;

let cachedAssetRead = null;
let cachedAssetReadAddress = null;
let cachedAssetReadProvider = null;

let cachedAssetWrite = null;
let cachedAssetWriteAddress = null;
let cachedAssetWriteSigner = null;

let cachedRegistryRead = null;
let cachedRegistryReadAddress = null;
let cachedRegistryReadProvider = null;

let cachedRegistryWrite = null;
let cachedRegistryWriteAddress = null;
let cachedRegistryWriteSigner = null;

let cachedAssetAbi = null;
let cachedRegistryAbi = null;

function sanitizeErrorMessage(message) {
    let text = String(message || "Unknown blockchain error");

    text = text.replace(/\b(?:https?|wss?):\/\/\S+/gi, "[REDACTED_URL]");

    const secrets = [
        process.env.SEPOLIA_RPC_URL?.trim(),
        process.env.RPC_URL?.trim(),
        process.env.PRIVATE_KEY?.trim(),
        process.env.PRIVATE_KEY?.trim()?.replace(/^0x/i, ""),
    ].filter(Boolean);

    for (const secret of secrets) {
        if (secret.length >= 8) {
            text = text.split(secret).join("[REDACTED]");
        }
    }

    return text;
}

function wrapBlockchainError(error, fallbackCode, fallbackMessage) {
    if (error instanceof BlockchainError) {
        return error;
    }

    const detail = sanitizeErrorMessage(
        error?.shortMessage || error?.message || fallbackMessage
    );

    const wrapped = new BlockchainError(
        fallbackCode,
        fallbackMessage ? `${fallbackMessage}: ${detail}` : detail,
        { transactionHash: error?.transactionHash }
    );

    return wrapped;
}

function loadAbiFromPaths(paths, label) {
    for (const filePath of paths) {
        if (!fs.existsSync(filePath)) {
            continue;
        }

        try {
            const parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
            if (Array.isArray(parsed?.abi) && parsed.abi.length > 0) {
                return parsed.abi;
            }
        } catch {
            throw new BlockchainError(
                "CONTRACT_INIT_ERROR",
                `Failed to parse ${label} contract ABI artifact`
            );
        }
    }

    throw new BlockchainError(
        "CONTRACT_INIT_ERROR",
        `${label} contract ABI artifact not found. Run "npx hardhat compile" first.`
    );
}

function getAssetAbi() {
    if (!cachedAssetAbi) {
        cachedAssetAbi = loadAbiFromPaths(ASSET_ARTIFACT_PATHS, "Asset");
    }
    return cachedAssetAbi;
}

function getRegistryAbi() {
    if (!cachedRegistryAbi) {
        cachedRegistryAbi = loadAbiFromPaths(
            [REGISTRY_ARTIFACT_PATH],
            "RevocationRegistry"
        );
    }
    return cachedRegistryAbi;
}

function getRpcUrl() {
    const rpcUrl = (
        process.env.SEPOLIA_RPC_URL || process.env.RPC_URL
    )?.trim();

    if (!rpcUrl) {
        throw new BlockchainError(
            "MISSING_RPC_URL",
            "SEPOLIA_RPC_URL is required in the environment"
        );
    }

    let parsedUrl;
    try {
        parsedUrl = new URL(rpcUrl);
    } catch {
        throw new BlockchainError(
            "MISSING_RPC_URL",
            "Configured SEPOLIA_RPC_URL is not a valid URL"
        );
    }

    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
        throw new BlockchainError(
            "MISSING_RPC_URL",
            "Configured SEPOLIA_RPC_URL must use http or https protocol"
        );
    }

    return rpcUrl;
}

function getValidatedContractAddress(envValue, label, missingCode) {
    const raw = envValue?.trim();

    if (!raw) {
        throw new BlockchainError(
            missingCode,
            `${label} is required in the environment`
        );
    }

    if (!ethers.isAddress(raw) || raw === ethers.ZeroAddress) {
        throw new BlockchainError(
            "INVALID_CONTRACT_ADDRESS",
            `${label} must be a valid non-zero Ethereum address`
        );
    }

    return ethers.getAddress(raw);
}

function getAssetContractAddress() {
    const raw = process.env.ASSET_CONTRACT_ADDRESS || process.env.CONTRACT_ADDRESS;
    return getValidatedContractAddress(
        raw,
        "ASSET_CONTRACT_ADDRESS",
        "MISSING_ASSET_ADDRESS"
    );
}

function getRegistryContractAddress() {
    return getValidatedContractAddress(
        process.env.REVOCATION_REGISTRY_ADDRESS,
        "REVOCATION_REGISTRY_ADDRESS",
        "MISSING_REGISTRY_ADDRESS"
    );
}

function createContractInstance(address, abi, runner, label) {
    try {
        return new ethers.Contract(address, abi, runner);
    } catch (error) {
        throw wrapBlockchainError(
            error,
            "CONTRACT_INIT_ERROR",
            `Failed to initialize ${label} contract`
        );
    }
}

export function resetBlockchainCache() {
    if (cachedProvider && typeof cachedProvider.destroy === "function") {
        try {
            cachedProvider.destroy();
        } catch {
            // Ignore provider teardown errors during reset.
        }
    }

    cachedProvider = null;
    cachedRpcUrl = null;
    cachedValidatedProvider = null;

    cachedSigner = null;
    cachedSignerKey = null;
    cachedSignerProvider = null;

    cachedAssetRead = null;
    cachedAssetReadAddress = null;
    cachedAssetReadProvider = null;

    cachedAssetWrite = null;
    cachedAssetWriteAddress = null;
    cachedAssetWriteSigner = null;

    cachedRegistryRead = null;
    cachedRegistryReadAddress = null;
    cachedRegistryReadProvider = null;

    cachedRegistryWrite = null;
    cachedRegistryWriteAddress = null;
    cachedRegistryWriteSigner = null;
}

export function getReadProvider() {
    const rpcUrl = getRpcUrl();

    if (cachedProvider && cachedRpcUrl === rpcUrl) {
        return cachedProvider;
    }

    if (cachedProvider && typeof cachedProvider.destroy === "function") {
        try {
            cachedProvider.destroy();
        } catch {
            // Ignore provider teardown errors when replacing provider.
        }
    }

    try {
        cachedProvider = new ethers.JsonRpcProvider(rpcUrl);
        cachedRpcUrl = rpcUrl;
        cachedValidatedProvider = null;
        return cachedProvider;
    } catch (error) {
        throw wrapBlockchainError(
            error,
            "RPC_CONNECTION_ERROR",
            "Failed to initialize Sepolia RPC provider"
        );
    }
}

export async function validateNetwork(provider = getReadProvider()) {
    if (provider === cachedProvider && cachedValidatedProvider === provider) {
        return { chainId: EXPECTED_CHAIN_ID };
    }

    let network;
    try {
        network = await provider.getNetwork();
    } catch (error) {
        throw wrapBlockchainError(
            error,
            "RPC_CONNECTION_ERROR",
            "Unable to connect to Sepolia RPC provider"
        );
    }

    if (!network || network.chainId !== EXPECTED_CHAIN_ID) {
        const received = network?.chainId?.toString?.() ?? "unknown";
        throw new BlockchainError(
            "WRONG_CHAIN_ID",
            `Wrong blockchain network: expected Sepolia chain ID ${EXPECTED_CHAIN_ID}, got ${received}`
        );
    }

    if (provider === cachedProvider) {
        cachedValidatedProvider = provider;
    }

    return network;
}

export function getSigner() {
    const privateKey = process.env.PRIVATE_KEY?.trim();

    if (!privateKey) {
        throw new BlockchainError(
            "MISSING_PRIVATE_KEY",
            "PRIVATE_KEY is required for blockchain write operations"
        );
    }

    const provider = getReadProvider();

    if (
        cachedSigner &&
        cachedSignerKey === privateKey &&
        cachedSignerProvider === provider
    ) {
        return cachedSigner;
    }

    try {
        cachedSigner = new ethers.Wallet(privateKey, provider);
        cachedSignerKey = privateKey;
        cachedSignerProvider = provider;
        return cachedSigner;
    } catch {
        throw new BlockchainError(
            "INVALID_PRIVATE_KEY",
            "Configured PRIVATE_KEY is not a valid Ethereum private key"
        );
    }
}

export function getAssetReadContract() {
    const address = getAssetContractAddress();
    const provider = getReadProvider();

    if (
        cachedAssetRead &&
        cachedAssetReadAddress === address &&
        cachedAssetReadProvider === provider
    ) {
        return cachedAssetRead;
    }

    cachedAssetRead = createContractInstance(
        address,
        getAssetAbi(),
        provider,
        "Asset read"
    );
    cachedAssetReadAddress = address;
    cachedAssetReadProvider = provider;

    return cachedAssetRead;
}

export function getRegistryReadContract() {
    const address = getRegistryContractAddress();
    const provider = getReadProvider();

    if (
        cachedRegistryRead &&
        cachedRegistryReadAddress === address &&
        cachedRegistryReadProvider === provider
    ) {
        return cachedRegistryRead;
    }

    cachedRegistryRead = createContractInstance(
        address,
        getRegistryAbi(),
        provider,
        "RevocationRegistry read"
    );
    cachedRegistryReadAddress = address;
    cachedRegistryReadProvider = provider;

    return cachedRegistryRead;
}

export function getRegistryWriteContract() {
    const address = getRegistryContractAddress();
    const signer = getSigner();

    if (
        cachedRegistryWrite &&
        cachedRegistryWriteAddress === address &&
        cachedRegistryWriteSigner === signer
    ) {
        return cachedRegistryWrite;
    }

    cachedRegistryWrite = createContractInstance(
        address,
        getRegistryAbi(),
        signer,
        "RevocationRegistry write"
    );
    cachedRegistryWriteAddress = address;
    cachedRegistryWriteSigner = signer;

    return cachedRegistryWrite;
}

// Backward-compatible write contract getter for Asset NFT minting.
export function getContract() {
    const address = getAssetContractAddress();
    const signer = getSigner();

    if (
        cachedAssetWrite &&
        cachedAssetWriteAddress === address &&
        cachedAssetWriteSigner === signer
    ) {
        return cachedAssetWrite;
    }

    cachedAssetWrite = createContractInstance(
        address,
        getAssetAbi(),
        signer,
        "Asset write"
    );
    cachedAssetWriteAddress = address;
    cachedAssetWriteSigner = signer;

    return cachedAssetWrite;
}

function extractTokenId(receipt, assetContract, expectedTokenId) {
    for (const log of receipt.logs) {
        if (log.address.toLowerCase() !== assetContract.target.toLowerCase()) {
            continue;
        }

        try {
            const parsed = assetContract.interface.parseLog(log);

            if (parsed?.name === "AssetMinted") {
                return (parsed.args.tokenId ?? parsed.args[0]).toString();
            }

            if (parsed?.name === "Transfer") {
                const from = parsed.args.from ?? parsed.args[0];
                const tokenId = parsed.args.tokenId ?? parsed.args[2];

                if (from === ethers.ZeroAddress) {
                    return tokenId.toString();
                }
            }
        } catch {
            // Ignore unrelated contract logs.
        }
    }

    return expectedTokenId?.toString() ?? null;
}

export async function mintNFT(to, metadataURI, options = {}) {
    let tx;

    try {
        const assetContract = getContract();
        const provider = assetContract.runner.provider;

        await validateNetwork(provider);

        const signerAddress = await assetContract.runner.getAddress();
        const deployedCode = await provider.getCode(assetContract.target);

        if (deployedCode === "0x") {
            throw new BlockchainError(
                "CONTRACT_INIT_ERROR",
                "Asset contract is not deployed on configured RPC"
            );
        }

        const isAuthorized = await assetContract.authorizedMinters(signerAddress);

        if (!isAuthorized) {
            throw new BlockchainError(
                "CONTRACT_INIT_ERROR",
                "Configured wallet is not an authorized minter"
            );
        }

        const expectedTokenId = await assetContract.safeMint.staticCall(
            to,
            metadataURI
        );

        tx = await assetContract.safeMint(to, metadataURI);

        if (options.onBroadcast) {
            try {
                await options.onBroadcast(tx.hash);
            } catch (error) {
                error.transactionHash = tx.hash;
                throw error;
            }
        }

        const receipt = await tx.wait();

        if (!receipt || receipt.status !== 1) {
            throw new BlockchainError(
                "RPC_CONNECTION_ERROR",
                "NFT mint transaction failed",
                { transactionHash: tx.hash }
            );
        }

        const tokenId = extractTokenId(
            receipt,
            assetContract,
            expectedTokenId
        );

        if (!tokenId) {
            throw new BlockchainError(
                "RPC_CONNECTION_ERROR",
                "Mint confirmed but token ID was not found",
                { transactionHash: tx.hash }
            );
        }

        return {
            tokenId,
            txHash: tx.hash,
            blockNumber: receipt.blockNumber,
        };
    } catch (error) {
        const wrapped = wrapBlockchainError(
            error,
            "RPC_CONNECTION_ERROR",
            "Mint transaction failed"
        );

        if (tx?.hash) {
            wrapped.transactionHash = tx.hash;
        }

        throw wrapped;
    }
}

export async function getMintTransactionStatus(txHash) {
    const provider = getReadProvider();
    const assetContract = getAssetReadContract();

    await validateNetwork(provider);

    let receipt;
    try {
        receipt = await provider.getTransactionReceipt(txHash);
    } catch (error) {
        throw wrapBlockchainError(
            error,
            "RPC_CONNECTION_ERROR",
            "Failed to fetch transaction receipt"
        );
    }

    if (!receipt) {
        return { status: "pending" };
    }

    if (receipt.status !== 1) {
        return {
            status: "failed",
            blockNumber: receipt.blockNumber,
        };
    }

    const tokenId = extractTokenId(receipt, assetContract, null);

    return {
        status: "confirmed",
        tokenId,
        blockNumber: receipt.blockNumber,
    };
}

export async function verifyOnChain(tokenId) {
    const assetContract = getAssetReadContract();
    const provider = getReadProvider();

    await validateNetwork(provider);

    try {
        const owner = await assetContract.ownerOf(tokenId);
        const metadataURI = await assetContract.tokenURI(tokenId);

        return {
            owner,
            metadataURI,
        };
    } catch (error) {
        throw wrapBlockchainError(
            error,
            "RPC_CONNECTION_ERROR",
            "Failed to verify asset on-chain"
        );
    }
}
