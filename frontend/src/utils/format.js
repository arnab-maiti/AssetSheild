export const KNOWN_CONTRACTS = {
    assetNft: "0x1c41ca43a8ba97940590994b00921b0ae787208f",
    network: "Sepolia",
    chainId: 11155111,
};

export function truncateAddress(value, head = 6, tail = 4) {
    if (!value || typeof value !== "string") return "—";
    if (value.length <= head + tail + 3) return value;
    return `${value.slice(0, head)}…${value.slice(-tail)}`;
}

export function truncateHash(value, head = 10, tail = 8) {
    return truncateAddress(value, head, tail);
}

export function formatDateTime(value) {
    if (!value) return "—";
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return "Invalid date";
    return date.toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
    });
}

export function isValidEthereumAddress(value) {
    return /^0x[0-9a-fA-F]{40}$/.test((value || "").trim());
}

export function isValidEvidenceHash(value) {
    const trimmed = (value || "").trim();
    if (!/^0x[0-9a-fA-F]{64}$/.test(trimmed)) return false;
    return trimmed.toLowerCase() !== `0x${"0".repeat(64)}`;
}

export function isValidTokenId(value) {
    const trimmed = String(value ?? "").trim();
    if (!/^\d+$/.test(trimmed)) return false;
    try {
        return BigInt(trimmed) > 0n;
    } catch {
        return false;
    }
}

export function isValidUuid(value) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        (value || "").trim()
    );
}

export function extractApiError(error) {
    const status = error?.response?.status ?? null;
    const data = error?.response?.data;
    const message =
        data?.message ||
        data?.data?.reason ||
        (error?.code === "ERR_NETWORK"
            ? "Cannot reach the AssetShield backend API. Ensure the server is running on port 5000."
            : error?.message || "An unexpected error occurred");

    const code = data?.data?.code || data?.code || null;

    return {
        status,
        code,
        message,
        data: data?.data ?? null,
    };
}

export const STATUS_META = {
    active: {
        label: "Active",
        tone: "emerald",
        description: "Eligible for verification subject to on-chain checks.",
    },
    revoked: {
        label: "Revoked",
        tone: "rose",
        description: "Permanently invalidated and non-verifiable.",
    },
    expired: {
        label: "Expired",
        tone: "amber",
        description: "Validity window has ended.",
    },
    suspended: {
        label: "Suspended",
        tone: "orange",
        description: "Temporarily invalid pending review.",
    },
    fraud_detected: {
        label: "Fraud Detected",
        tone: "red",
        description: "Flagged; requires explicit administrative resolution.",
    },
    pending_mint: {
        label: "Pending Mint",
        tone: "violet",
        description: "Registered and awaiting on-chain mint confirmation.",
    },
    mint_failed: {
        label: "Mint Failed",
        tone: "rose",
        description: "Blockchain mint failed; not verifiable.",
    },
    verified: {
        label: "Verified",
        tone: "emerald",
        description: "Passed database, NFT, metadata, and registry checks.",
    },
    unavailable: {
        label: "Unavailable",
        tone: "amber",
        description: "Registry or RPC unavailable — fail-closed protection active.",
    },
    completed: {
        label: "Completed",
        tone: "emerald",
        description: "On-chain revocation confirmed.",
    },
    pending: {
        label: "Pending",
        tone: "violet",
        description: "Queued in blockchain outbox for worker processing.",
    },
    processing: {
        label: "Processing",
        tone: "sky",
        description: "Claimed by outbox worker.",
    },
    failed: {
        label: "Failed",
        tone: "rose",
        description: "Execution failed; review last error.",
    },
};

export function safeExternalUrl(url) {
    if (typeof url !== "string") return null;
    try {
        const parsed = new URL(url);
        if (parsed.protocol === "https:" || parsed.protocol === "http:") {
            return parsed.href;
        }
        return null;
    } catch {
        return null;
    }
}

export function getEtherscanTxUrl(txHash) {
    if (typeof txHash !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
        return null;
    }
    return `https://sepolia.etherscan.io/tx/${txHash}`;
}

export function getEtherscanAddressUrl(address) {
    if (!isValidEthereumAddress(address)) return null;
    return `https://sepolia.etherscan.io/address/${address}`;
}
