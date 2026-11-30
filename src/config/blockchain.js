
import "dotenv/config";
import { createRequire } from "node:module";
import { ethers } from "ethers";

const require = createRequire(import.meta.url);
const contractABI = require("../abi/Asset.json").abi;

let contract;

function requireEnv(name, value) {
    if (!value) {
        throw new Error(`${name} is required in the environment`);
    }

    return value;
}

export function getContract() {
    if (contract) return contract;

    const rpcUrl = requireEnv(
        "RPC_URL",
        process.env.RPC_URL || process.env.SEPOLIA_RPC_URL
    );

    const privateKey = requireEnv("PRIVATE_KEY", process.env.PRIVATE_KEY);
    const contractAddress = requireEnv(
        "CONTRACT_ADDRESS",
        process.env.CONTRACT_ADDRESS
    );

    const provider = new ethers.JsonRpcProvider(rpcUrl);
    const wallet = new ethers.Wallet(privateKey, provider);

    contract = new ethers.Contract(contractAddress, contractABI, wallet);

    return contract;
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

        const signerAddress = await assetContract.runner.getAddress();
        const deployedCode = await assetContract.runner.provider.getCode(
            assetContract.target
        );

        if (deployedCode === "0x") {
            throw new Error("Asset contract is not deployed on configured RPC");
        }

        const isAuthorized = await assetContract.authorizedMinters(signerAddress);

        if (!isAuthorized) {
            throw new Error("Configured wallet is not an authorized minter");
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
            const error = new Error("NFT mint transaction failed");
            error.transactionHash = tx.hash;
            throw error;
        }

        const tokenId = extractTokenId(
            receipt,
            assetContract,
            expectedTokenId
        );

        if (!tokenId) {
            const error = new Error("Mint confirmed but token ID was not found");
            error.transactionHash = tx.hash;
            throw error;
        }

        return {
            tokenId,
            txHash: tx.hash,
            blockNumber: receipt.blockNumber,
        };
    } catch (error) {
        if (tx?.hash) {
            error.transactionHash = tx.hash;
        }

        throw error;
    }
}

export async function getMintTransactionStatus(txHash) {
    const assetContract = getContract();
    const provider = assetContract.runner.provider;

    const receipt = await provider.getTransactionReceipt(txHash);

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
    const assetContract = getContract();

    const owner = await assetContract.ownerOf(tokenId);
    const metadataURI = await assetContract.tokenURI(tokenId);

    return {
        owner,
        metadataURI,
    };
}
