
import axios from "axios";
import FormData from "form-data";

function getPinataHeaders() {
    const apiKey = process.env.PINATA_API_KEY;
    const secret = process.env.PINATA_SECRET_API_KEY;

    if (!apiKey || !secret) {
        throw new Error("Pinata credentials are not configured");
    }

    return {
        pinata_api_key: apiKey,
        pinata_secret_api_key: secret,
    };
}

export async function uploadFileToIPFS(file) {
    if (!file?.buffer || !file.originalname) {
        throw new Error("A valid file is required for IPFS upload");
    }

    const formData = new FormData();
    formData.append("file", file.buffer, file.originalname);

    const response = await axios.post(
        "https://api.pinata.cloud/pinning/pinFileToIPFS",
        formData,
        {
            maxBodyLength: Infinity,
            timeout: 60000,
            headers: {
                ...formData.getHeaders(),
                ...getPinataHeaders(),
            },
        }
    );

    const ipfsHash = response.data?.IpfsHash;

    if (!ipfsHash) {
        throw new Error("Pinata did not return an IPFS hash");
    }

    return `https://gateway.pinata.cloud/ipfs/${ipfsHash}`;
}

export async function uploadMetadataToIPFS(metadata) {
    const response = await axios.post(
        "https://api.pinata.cloud/pinning/pinJSONToIPFS",
        metadata,
        {
            timeout: 60000,
            headers: {
                ...getPinataHeaders(),
                "Content-Type": "application/json",
            },
        }
    );

    const ipfsHash = response.data?.IpfsHash;

    if (!ipfsHash) {
        throw new Error("Pinata did not return a metadata IPFS hash");
    }

    return `https://gateway.pinata.cloud/ipfs/${ipfsHash}`;
}
