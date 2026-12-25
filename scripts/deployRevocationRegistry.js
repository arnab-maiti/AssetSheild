import "dotenv/config";
import { network } from "hardhat";

const EXPECTED_CHAIN_ID = 11155111n;

function sanitizeMessage(message) {
    return String(message || "Unknown error").replace(
        /\b(?:https?|wss?):\/\/\S+/gi,
        "[REDACTED_URL]"
    );
}

async function main() {
    const connection = await network.create();
    const { ethers } = connection;

    const providerNetwork = await ethers.provider.getNetwork();
    const chainId = providerNetwork.chainId;
    const networkName = providerNetwork.name || connection.networkName || "unknown";

    if (chainId !== EXPECTED_CHAIN_ID) {
        throw new Error(
            `Invalid network chain ID: expected ${EXPECTED_CHAIN_ID} (Sepolia), got ${chainId}. ` +
                `Run with --network sepolia using a valid SEPOLIA_RPC_URL configuration.`
        );
    }

    const signers = await ethers.getSigners();
    if (!signers || signers.length === 0) {
        throw new Error(
            "No deployer signer configured. Ensure PRIVATE_KEY is set for the selected network."
        );
    }

    const [deployer] = signers;
    const deployerAddress = await deployer.getAddress();

    if (!ethers.isAddress(deployerAddress) || deployerAddress === ethers.ZeroAddress) {
        throw new Error("Resolved deployer address is invalid.");
    }

    const rawInitialOwner = process.env.INITIAL_OWNER?.trim();
    const initialOwnerInput = rawInitialOwner ? rawInitialOwner : deployerAddress;

    if (!ethers.isAddress(initialOwnerInput)) {
        throw new Error("Invalid INITIAL_OWNER address format.");
    }

    const initialOwner = ethers.getAddress(initialOwnerInput);
    if (initialOwner === ethers.ZeroAddress) {
        throw new Error("INITIAL_OWNER cannot be the zero address.");
    }

    const balance = await ethers.provider.getBalance(deployerAddress);
    if (balance === 0n) {
        throw new Error(
            "Deployer wallet has 0 Sepolia ETH. Fund the configured deployer account and retry."
        );
    }

    console.log("Deploying RevocationRegistry...");
    console.log("Network:", networkName);
    console.log("Chain ID:", chainId.toString());
    console.log("Deployer:", deployerAddress);
    console.log("Initial Owner:", initialOwner);

    const contract = await ethers.deployContract("RevocationRegistry", [
        initialOwner,
    ]);

    const deploymentTx = contract.deploymentTransaction();
    if (!deploymentTx) {
        throw new Error("Deployment transaction metadata is unavailable.");
    }

    await contract.waitForDeployment();

    const contractAddress = await contract.getAddress();
    const onChainOwner = await contract.owner();
    const ownerAuthorized = await contract.authorizedRevokers(initialOwner);

    if (onChainOwner !== initialOwner) {
        throw new Error(
            `Post-deployment verification failed: expected owner ${initialOwner}, got ${onChainOwner}.`
        );
    }

    if (!ownerAuthorized) {
        throw new Error(
            "Post-deployment verification failed: initial owner is not authorized as a revoker."
        );
    }

    console.log("RevocationRegistry deployed successfully.");
    console.log("Contract Address:", contractAddress);
    console.log("Deployer:", deployerAddress);
    console.log("Owner:", onChainOwner);
    console.log("Owner Authorized:", ownerAuthorized);
    console.log("Network:", networkName);
    console.log("Chain ID:", chainId.toString());
    console.log("Deployment Tx Hash:", deploymentTx.hash);
    console.log(
        "Next step: save Contract Address as REVOCATION_REGISTRY_ADDRESS in .env and run npm run verify:revocation."
    );
}

main().catch((error) => {
    console.error(
        "RevocationRegistry deployment failed:",
        sanitizeMessage(error?.shortMessage || error?.message)
    );
    process.exitCode = 1;
});
