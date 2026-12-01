
import "dotenv/config";
import { createRequire } from "node:module";
import { ethers } from "ethers";

const require = createRequire(import.meta.url);
const abi = require("../src/abi/Asset.json").abi;

async function verifyDeployment() {
    const rpcUrl = process.env.RPC_URL || process.env.SEPOLIA_RPC_URL;
    const privateKey = process.env.PRIVATE_KEY;
    const contractAddress = process.env.CONTRACT_ADDRESS;

    if (!rpcUrl || !privateKey || !contractAddress) {
        throw new Error("RPC_URL, PRIVATE_KEY and CONTRACT_ADDRESS are required");
    }

    if (!ethers.isAddress(contractAddress)) {
        throw new Error("Invalid contract address");
    }

    const provider = new ethers.JsonRpcProvider(rpcUrl);

    try {
        const network = await provider.getNetwork();

        console.log("Connected chain ID:", network.chainId.toString());

        if (network.chainId !== 11155111n) {
            throw new Error("Wrong network. Expected Sepolia chain ID 11155111");
        }

        const code = await provider.getCode(contractAddress);

        if (code === "0x") {
            throw new Error("No deployed contract found at configured address");
        }

        const contract = new ethers.Contract(
            contractAddress,
            abi,
            provider
        );

        const signerAddress = new ethers.Wallet(privateKey).address;

        const owner = await contract.owner();
        const authorized = await contract.authorizedMinters(signerAddress);
        const supportsERC721 = await contract.supportsInterface("0x80ac58cd");

        console.log("Contract deployed:", true);
        console.log("Contract owner:", owner);
        console.log("Backend signer authorized:", authorized);
        console.log("ERC721 supported:", supportsERC721);

        if (!authorized) {
            throw new Error("Backend signer is not an authorized minter");
        }

        if (!supportsERC721) {
            throw new Error("Contract does not report ERC721 interface support");
        }

        console.log("Deployment verification successful");
    } finally {
        await provider.destroy();
    }
}

verifyDeployment().catch((error) => {
    console.error("Deployment verification failed:", error.message);
    process.exitCode = 1;
});
